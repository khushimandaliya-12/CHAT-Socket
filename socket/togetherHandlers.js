const { chatRefusal } = require('../utils/contacts');
const { isGame, startRound, playMove, gameView, drawableBoard } = require('../utils/games');
const { cleanPoint, cleanStroke, addStroke, removeStroke, clearBoard } = require('../utils/board');
const {
  KINDS,
  createVideo,
  cleanVideoId,
  cleanPlayback,
  videoNow,
  createSession,
  snapshot,
} = require('../utils/together');

// ======================================================================
//  "Saathe doro" / "Saathe juo" / "Saathe ramo" (1-to-1). Niyam ane data: utils/together.js, utils/games/
//
//  invite -> samne vala ne aamantran -> join -> banne na tab ek j room "together_<id>" ma.
//  Pachhi je kai thay (line, aangli, play / pause, chaal) e server thi pasar thai ne e room ma jay.
//  Ek user ek samaye ek j session ma.
// ======================================================================
const INVITE_LIMIT_MS = 60000; // aatla samay ma javab na aave to aamantran puru
const RETURN_WAIT_MS = 20000; // refresh / net gayu: pacha aavva ni aatli raah (call jetli j)

const sessions = new Map(); // { sessionId: session }

const isIn = (session, userId) => session.host.id === userId || session.guest.id === userId;
const sessionOf = (userId) => [...sessions.values()].find((s) => isIn(s, userId));
const roomOf = (session) => `together_${session.id}`;

function setTimer(session, key, ms, fn) {
  clearTimeout(session.timers.get(key));
  session.timers.set(key, setTimeout(fn, ms));
}

// reason = 'left' | 'declined' | 'no_answer' | 'lost' (kem puru thayu, frontend sandesh batave)
function finish(io, session, reason, by = null) {
  if (!sessions.delete(session.id)) return;
  session.timers.forEach(clearTimeout);
  // Banne na badha tab: jodayela tab screen bandh kare, baki na aamantran kadhe
  io.to([`user_${session.host.id}`, `user_${session.guest.id}`]).emit('together:ended', { id: session.id, reason, by });
  io.in(roomOf(session)).socketsLeave(roomOf(session));
}

function registerTogetherHandlers({ io, socket, me, tabCount }) {
  const answer = (reply, result) => typeof reply === 'function' && reply(result);
  let current = null; // AA tab kaya session ma che

  // Browser khotu (null, akshar) mokle to pan handler ne hamesha object j male, etle server na pade
  const on = (event, handler) =>
    socket.on(event, (data, reply) => handler(data && typeof data === 'object' ? data : {}, reply));

  // Aa tab ne session ma muko (navo session, join, ke refresh pachhi pachho)
  const enter = (session) => {
    const oldTab = session.sockets.get(me);
    if (oldTab && oldTab !== socket.id) {
      io.to(oldTab).emit('together:ended', { id: session.id, reason: 'moved' }); // bija tab ma khulyu
      io.in(oldTab).socketsLeave(roomOf(session));
    }
    clearTimeout(session.timers.get(me));
    session.sockets.set(me, socket.id);
    socket.join(roomOf(session));
    current = session;
  };

  // Chalu session, jo aa j tab ema hoy to (bahar no koi event mokle to undefined)
  const active = (kind) =>
    current && sessions.has(current.id) && current.kind === kind && current.sockets.get(me) === socket.id ? current : undefined;

  const sendInvite = (session, to) =>
    to.emit('together:invited', { id: session.id, kind: session.kind, from: session.host.id, name: session.host.name });

  // Page aamantran pachhi khulyu: haju javab baki hoy to batavo
  const waiting = sessionOf(me);
  if (waiting && !waiting.joined && waiting.guest.id === me) sendInvite(waiting, socket);

  // ---------- Aamantran: { to, kind: 'draw' | 'watch' | 'game' } -> { session } ----------
  on('together:invite', async ({ to, kind }, reply) => {
    try {
      const toId = Number(to);
      if (!Number.isInteger(toId) || toId === me || !KINDS.includes(kind)) return answer(reply, { error: 'Invalid request' });
      const error = await chatRefusal(me, toId);
      if (error) return answer(reply, { error });
      if (tabCount(toId) === 0) return answer(reply, { error: 'User is offline' });

      const mine = sessionOf(me);
      if (mine) {
        if (!mine.joined && mine.guest.id === me) return answer(reply, { error: `${mine.host.name} already invited you. Tap Join` });
        // Maro juno tab bandh thai gayo hoy to raah na juo
        if (mine.sockets.has(me)) return answer(reply, { error: 'You are already in a session in another tab' });
        finish(io, mine, 'left', me);
      }
      if (sessionOf(toId)) return answer(reply, { error: 'This person is busy in another session' });

      const session = createSession(kind, { id: me, name: socket.user.name }, { id: toId, name: '' });
      sessions.set(session.id, session);
      enter(session);
      setTimer(session, 'invite', INVITE_LIMIT_MS, () => finish(io, session, 'no_answer'));
      sendInvite(session, io.to(`user_${toId}`));
      answer(reply, { session: snapshot(session, me) });
    } catch (err) {
      console.error('❌ Together invite error:', err.message);
      answer(reply, { error: 'Could not start' });
    }
  });

  // ---------- Aamantran sweekaryu: { id } -> { session } ----------
  on('together:join', async ({ id }, reply) => {
    try {
      const refused = sessions.has(id) && (await chatRefusal(me, sessions.get(id).host.id)); // aatli var ma block?
      const session = sessions.get(id); // DB ni raah vachche puru thayu hoy shake
      if (!session || session.guest.id !== me || session.joined) return answer(reply, { error: 'This invite has ended' });
      if (refused) return answer(reply, { error: refused });
      clearTimeout(session.timers.get('invite'));
      session.joined = true;
      session.guest.name = socket.user.name;
      enter(session);
      socket.to(roomOf(session)).emit('together:peer', { joined: true, away: false });
      socket.to(`user_${me}`).emit('together:handled', { id }); // mara bija tab mathi aamantran kadho
      answer(reply, { session: snapshot(session, me) });
    } catch (err) {
      console.error('❌ Together join error:', err.message);
      answer(reply, { error: 'Could not join' });
    }
  });

  // ---------- Refresh / net pachhu aavyu / fari taju joie: { id } -> { session } ----------
  on('together:resume', ({ id }, reply) => {
    const session = sessions.get(id);
    const wasInside = session && isIn(session, me) && (session.joined || session.host.id === me);
    if (!wasInside) return answer(reply, { error: 'This session has ended' });
    enter(session);
    if (session.joined) socket.to(roomOf(session)).emit('together:peer', { joined: true, away: false });
    answer(reply, { session: snapshot(session, me) });
  });

  // ---------- Na padi / bahar nikalya: { id } ----------
  on('together:leave', ({ id }) => {
    const session = sessions.get(id);
    if (!session || !isIn(session, me)) return;
    finish(io, session, session.guest.id === me && !session.joined ? 'declined' : 'left', me);
  });

  // ---------- ✏️ Saathe doro, ane "Draw and guess" ramat ----------
  // Hu atyare je board par dori shaku: { room, board } (ramat ma fakt dornar)
  const myBoard = () => {
    const drawing = active('draw');
    if (drawing) return { room: roomOf(drawing), board: drawing.board };
    const playing = active('game');
    const board = playing && drawableBoard(playing.game, me);
    return board ? { room: roomOf(playing), board } : null;
  };

  // Line no tukdo: { epoch, id, color, size, points: [x, y, x, y ...] }
  on('together:draw', (data) => {
    const open = myBoard();
    const part = open && cleanStroke(data, me);
    if (!part || data.epoch !== open.board.epoch) return; // board saaf thaya pehla ni juni line
    const result = addStroke(open.board, part);
    if (result === 'ok') socket.to(open.room).emit('together:draw', { ...part, epoch: data.epoch });
    if (result === 'full') socket.emit('together:board-full');
  });

  // Aangli / mouse kya che: { x, y }, athva khali = board parthi hati gayu
  on('together:pointer', (point) => {
    const open = myBoard();
    if (open) socket.to(open.room).emit('together:pointer', cleanPoint(point));
  });

  on('together:undo', ({ id }) => {
    const open = myBoard();
    if (open && removeStroke(open.board, id, me)) socket.to(open.room).emit('together:undo', { id });
  });

  // Banne ne (mane pan) server thi j khabar pade, etle banne board ek sarkha rahe
  on('together:clear', () => {
    const open = myBoard();
    if (!open) return;
    clearBoard(open.board);
    io.to(open.room).emit('together:cleared', { epoch: open.board.epoch, by: me });
  });

  // ---------- 📺 Saathe juo ----------
  // Sandesh BANNE ne jay: ek saathe be jan dabave to pan server no chhello j saacho.
  const shareVideo = (session, seq) => io.to(roomOf(session)).emit('together:video', { ...videoNow(session.video), by: me, seq });

  on('together:video', ({ videoId, seq }) => {
    const session = active('watch');
    const id = cleanVideoId(videoId);
    if (!session || !id) return;
    session.video = createVideo(id);
    shareVideo(session, seq);
  });

  // Play / pause / aagal-pachal: { videoId, playing, position }
  on('together:playback', ({ videoId, seq, ...data }) => {
    const session = active('watch');
    const playback = cleanPlayback(data);
    if (!session || !playback || videoId !== session.video.videoId) return; // aatli var ma video badlai gayo
    session.video = { videoId, ...playback, at: Date.now() };
    shareVideo(session, seq);
  });

  // "Atyare kai second chale che?" (thodi thodi vaare, jethi aagal-pachal na thai javay)
  on('together:sync', (_, reply) => {
    const session = active('watch');
    if (session) answer(reply, videoNow(session.video));
  });

  // ---------- 🎮 Saathe ramo ----------
  // Darek ne potani najar nu chitra: samne vala no chhupo hath pehla thi na jay
  const shareGame = (session) =>
    session.sockets.forEach((socketId, userId) =>
      io.to(socketId).emit('together:game', { id: session.id, game: gameView(session.game, userId) }),
    );

  // Ramat pasand kari ke navo dav: { type, round }. round = mane dekhato dav (banne ek saathe dabave to ek j vaar)
  on('together:game-start', ({ type, round }) => {
    const session = active('game');
    if (!session || !isGame(type) || round !== session.game.round) return;
    if (startRound(session.game, type)) shareGame(session);
  });

  // Chaal: { round, move }
  on('together:game-move', ({ round, move }) => {
    const session = active('game');
    if (!session?.joined || round !== session.game.round) return;
    if (playMove(session.game, me, move)) shareGame(session);
  });

  // ---------- Tab bandh / refresh / net gayu ----------
  socket.on('disconnect', (reason) => {
    const session = current;
    if (!session || !sessions.has(session.id) || session.sockets.get(me) !== socket.id) return;
    session.sockets.delete(me);
    if (reason === 'client namespace disconnect') return finish(io, session, 'left', me); // logout
    if (session.joined) io.to(roomOf(session)).emit('together:peer', { joined: true, away: true });
    setTimer(session, me, RETURN_WAIT_MS, () => finish(io, session, 'lost', me));
  });
}

module.exports = registerTogetherHandlers;
