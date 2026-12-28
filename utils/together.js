// ======================================================================
//  "Saathe" (Together) session: be jan ek saathe dore ('draw'), YouTube juve ('watch') ke rame ('game').
//  Badhu fakt server ni memory ma (DB nahi): session puru etle bhunsai jay.
//
//  Ahi fakt data ane tapas. Socket na event: socket/togetherHandlers.js, drawing board: utils/board.js
//  Browser thi aavelu kashu sidhu nathi manatu, etle dar "clean..." function khotu hoy to null aape.
// ======================================================================
const { createGame, gameView, gameBoard } = require('./games');
const { isNumberIn, createBoard, boardView } = require('./board');

const KINDS = ['draw', 'watch', 'game'];
const MAX_VIDEO_SECONDS = 24 * 60 * 60;

// ---------- Video ----------
// position = "at" samaye video kai second par hati. Chalu hoy to haal ni second = position + vitelo samay.
const createVideo = (videoId = null) => ({ videoId, playing: Boolean(videoId), position: 0, at: Date.now() });

const cleanVideoId = (id) => (typeof id === 'string' && /^[\w-]{11}$/.test(id) ? id : null);

function cleanPlayback({ playing, position }) {
  if (typeof playing !== 'boolean' || !isNumberIn(position, 0, MAX_VIDEO_SECONDS)) return null;
  return { playing, position };
}

// Browser ne mokalva: position = ATYARE ni second (browser ni ghadiyal khoti hoy to pan chale)
function videoNow({ videoId, playing, position, at }) {
  return { videoId, playing, position: playing ? position + (Date.now() - at) / 1000 : position };
}

// ---------- Session ----------
let lastId = 0;

// host = jene bolavya, guest = jene aamantran malyu. sockets = kayo tab session ma che { userId: socketId }
function createSession(kind, host, guest) {
  lastId += 1;
  return {
    id: `${Date.now().toString(36)}-${lastId}`,
    kind,
    host, // { id, name }
    guest,
    joined: false, // guest aavyo?
    sockets: new Map(),
    timers: new Map(), // { userId: "pachho aave eni raah" }, 'invite' = javab ni raah
    board: createBoard(),
    video: createVideo(),
    game: createGame([host.id, guest.id]),
  };
}

const otherOf = (session, userId) => (session.host.id === userId ? session.guest : session.host);

const CONTENT = {
  draw: ({ board }) => ({ board: boardView(board) }),
  watch: ({ video }) => ({ video: videoNow(video) }),
  game: ({ game }, me) => ({ game: gameView(game, me), board: gameBoard(game) }),
};

// Session nu haal nu puru chitra (jodaav tyare ke refresh pachhi)
function snapshot(session, me) {
  const peer = otherOf(session, me);
  return {
    id: session.id,
    kind: session.kind,
    peer,
    joined: session.joined,
    peerAway: session.joined && !session.sockets.has(peer.id),
    ...CONTENT[session.kind](session, me),
  };
}

module.exports = {
  KINDS,
  createVideo,
  cleanVideoId,
  cleanPlayback,
  videoNow,
  createSession,
  otherOf,
  snapshot,
};
