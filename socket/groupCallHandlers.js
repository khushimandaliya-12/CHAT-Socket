const db = require('../config/db').promise();
const { writeLogs } = require('../utils/callLogs');
const { notifyCall } = require('../utils/push');

// ======================================================================
//  GROUP CALL (mesh: dar vyakti bija dar vyakti sathe sidho jodaay)
//  Navo aavnar badha juna loko ne "offer" mokle. Server fakt postman che, ane "andar kon che" yaad rakhe che.
//
//  Niyam: yaadi badlay ane badha ne khabar pade e vachche kyarey "await" nahi.
//  Nahi to be jana ek sathe aave tyare ek bija ni khabar chuki jay.
// ======================================================================

// { groupId: { name, type, startedBy, everJoined: Set, participants: Map(userId -> { name, socketId, joinedAt }),
//              away: Map(userId -> { joinedAt, leftAt }), aloneTimer } }
// away = refresh karyu / net gayu: kadach pachha aave, etle history haju lakhi nathi
const groupCalls = new Map();
const MAX_PEOPLE = 6; // dar vyakti badha sathe jodaay, etle vadhu loko = vadhu load
const NO_ONE_JOINED_MS = 60000; // call sharu karyo pan koi na aavyu
const RETURN_WAIT_MS = 20000; // refresh karyu / net gayu: aatlo samay pacha aavva ni raah

// Hu aa group no member chhu? (group nu naam pan aapo)
async function groupOf(groupId, userId) {
  const [rows] = await db.query(
    'SELECT g.id, g.name FROM chat_groups g JOIN group_members gm ON gm.group_id = g.id WHERE g.id = ? AND gm.user_id = ?',
    [groupId, userId]
  );
  return rows[0] || null;
}
async function groupMemberIds(groupId) {
  const [rows] = await db.query('SELECT user_id FROM group_members WHERE group_id = ?', [groupId]);
  return rows.map((r) => r.user_id);
}
const participantList = (room) => [...room.participants].map(([id, p]) => ({ id, name: p.name }));

const logError = (err) => console.error('❌ Group call error:', err.message);

// Group na badha member ne: "call chalu che, aatla loko andar che" (Join button ane 📞 nishani mate).
// Sthiti member ni yaadi aavya PACHHI vancho, jethi hamesha chhelli j sthiti jay (juni pachhal thi na pahonche).
async function broadcastState(io, groupId) {
  const memberIds = await groupMemberIds(groupId);
  const room = groupCalls.get(groupId);
  const state = { group_id: groupId, type: room?.type || null, participants: room ? participantList(room) : [] };
  for (const id of memberIds) io.to(`user_${id}`).emit('call:group-state', state);
}

const completedLog = (room, groupId, userId, { joinedAt, leftAt = Date.now() }) => ({
  user_id: userId,
  group_id: groupId,
  direction: room.startedBy === userId ? 'out' : 'in',
  type: room.type,
  status: 'completed',
  duration_sec: Math.round((leftAt - joinedAt) / 1000),
});

// Call puro: haju andar hoy emne bahar kadho, ane je kyarey na aavya emne "missed"
async function finishRoom(io, groupId, reason) {
  const room = groupCalls.get(groupId);
  if (!room) return;
  clearTimeout(room.aloneTimer);
  groupCalls.delete(groupId);
  const logs = [];
  for (const [id, p] of room.participants) {
    io.to(p.socketId).emit('call:group-ended', { group_id: groupId, reason });
    logs.push(completedLog(room, groupId, id, p));
  }
  for (const [id, p] of room.away) logs.push(completedLog(room, groupId, id, p));
  await broadcastState(io, groupId);
  for (const id of await groupMemberIds(groupId)) {
    if (room.everJoined.has(id)) continue;
    logs.push({ user_id: id, group_id: groupId, direction: 'in', type: room.type, status: 'missed' });
    notifyCall(id, { chat: { type: 'group', id: groupId }, title: room.name, type: room.type, missed: true });
  }
  await writeLogs(io, logs);
}

// Ek j vyakti (ke koi nahi) bachi hoy to kayam eklo na rahe: samay puro thay etle call bandh
function watchAlone(io, groupId, ms, reason) {
  const room = groupCalls.get(groupId);
  clearTimeout(room.aloneTimer);
  if (room.participants.size > 1) return;
  room.aloneTimer = setTimeout(() => finishRoom(io, groupId, reason).catch(logError), ms);
}

// Ek vyakti bahar. hungUp = jaate Leave dabavyu (nahi to refresh / net gayu / tab bandh, kadach pachho aave)
async function removeParticipant(io, groupId, userId, { hungUp }) {
  const room = groupCalls.get(groupId);
  const p = room.participants.get(userId);
  room.participants.delete(userId);
  for (const other of room.participants.values()) {
    io.to(other.socketId).emit('call:group-peer-left', { group_id: groupId, user_id: userId });
  }
  if (!hungUp) room.away.set(userId, { joinedAt: p.joinedAt, leftAt: Date.now() });
  if (hungUp && room.participants.size <= 1) {
    await finishRoom(io, groupId, 'ended'); // 1-to-1 ni jem: samne koi nathi to call puro
  } else {
    watchAlone(io, groupId, RETURN_WAIT_MS, 'ended');
    await broadcastState(io, groupId);
  }
  if (hungUp) await writeLogs(io, [completedLog(room, groupId, userId, p)]);
}

function registerGroupCallHandlers({ io, socket, me }) {
  // Aa tab na join / leave ek pachhi ek chale. Nahi to "join" DB ni raah ma hoy tyare aavelu "leave" chuki jay.
  let queue = Promise.resolve();
  const inOrder = (job) => {
    queue = queue.then(job).catch(logError);
  };
  const iAmIn = (groupId) => groupCalls.get(groupId)?.participants.get(me)?.socketId === socket.id;

  // Call sharu karo athva chalu call ma join thao: { group_id, type, rejoin } -> { ok, type, group_name, participants }
  //   participants = pehlethi andar che e loko (navo aavnar emne offer mokle)
  //   rejoin = refresh pachhi / net pachhu aavyu; call puro thai gayo hoy to navo call sharu NA karo
  const join = async ({ group_id, type, rejoin }, done) => {
    const groupId = Number(group_id);
    const group = Number.isInteger(groupId) && (await groupOf(groupId, me));
    if (!group) return done({ error: 'You are not in this group' });
    if (!socket.connected) return; // raah ma tab bandh thai gayu

    // Khali room (badha jata rahya, pachha aavva ni raah): navo call navesar sharu thay, jethi ring vage
    if (!rejoin && groupCalls.get(groupId)?.participants.size === 0) await finishRoom(io, groupId, 'ended');

    let room = groupCalls.get(groupId);
    const isNew = !room;
    if (isNew && rejoin) return done({ error: 'Group call ended' });
    if (!isNew && !room.participants.has(me) && room.participants.size >= MAX_PEOPLE) {
      return done({ error: `Group call is full (max ${MAX_PEOPLE})` });
    }
    if (isNew) {
      room = { name: group.name, type: type === 'video' ? 'video' : 'audio', startedBy: me, everJoined: new Set(), participants: new Map(), away: new Map() };
      groupCalls.set(groupId, room);
    }

    // Hu pehlethi andar chhu (biju tab, athva net gaya pehla nu junu connection) -> juni jagya khali, navi chalu
    const old = room.participants.get(me);
    if (old) {
      room.participants.delete(me);
      if (old.socketId !== socket.id) io.to(old.socketId).emit('call:group-moved', { group_id: groupId });
    }
    const existing = participantList(room);
    const others = [...room.participants.values()];
    const joinedAt = (old || room.away.get(me))?.joinedAt || Date.now();
    room.away.delete(me);
    room.participants.set(me, { name: socket.user.name, socketId: socket.id, joinedAt });
    room.everJoined.add(me);

    // PEHLA mane javab, pachhi juna loko ne khabar (e have maro offer svikarshe)
    done({ ok: true, type: room.type, group_name: group.name, participants: existing });
    for (const other of others) {
      io.to(other.socketId).emit('call:group-peer-joined', { group_id: groupId, user_id: me, name: socket.user.name });
    }
    socket.to(`user_${me}`).emit('call:handled', { group_id: groupId }); // mara bija tab ni ring bandh
    watchAlone(io, groupId, isNew ? NO_ONE_JOINED_MS : RETURN_WAIT_MS, isNew ? 'no_answer' : 'ended');

    await broadcastState(io, groupId);
    if (!isNew) return;
    const memberIds = await groupMemberIds(groupId);
    if (groupCalls.get(groupId) !== room) return; // aatli var ma call kapai gayo -> ring na vagaado
    for (const id of memberIds) {
      if (id === me) continue;
      io.to(`user_${id}`).emit('call:group-ring', {
        group_id: groupId,
        group_name: group.name,
        type: room.type,
        from: me,
        name: socket.user.name,
      });
      notifyCall(id, { chat: { type: 'group', id: groupId }, callerId: me, title: `${socket.user.name} @ ${group.name}`, type: room.type });
    }
  };

  socket.on('call:group-join', (data, reply) => {
    const done = (r) => typeof reply === 'function' && reply(r);
    inOrder(() =>
      join(data || {}, done).catch((err) => {
        logError(err);
        done({ error: 'Could not join the call' });
      })
    );
  });

  socket.on('call:group-leave', ({ group_id } = {}) => {
    const groupId = Number(group_id);
    inOrder(() => iAmIn(groupId) && removeParticipant(io, groupId, me, { hungUp: true }));
  });

  // Ring vagti hati ne "Decline" -> mara bija tab ni ring pan bandh
  socket.on('call:group-decline', ({ group_id } = {}) => {
    socket.to(`user_${me}`).emit('call:handled', { group_id: Number(group_id) });
  });

  // WebRTC na sandesh (offer / answer / ice). SURAKSHA: fakt tyare j jyare banne kharekhar aa j call ma hoy.
  socket.on('call:signal', ({ to, data } = {}) => {
    if (!data?.group_id) return; // 1-to-1 no sandesh
    const groupId = Number(data.group_id);
    const target = groupCalls.get(groupId)?.participants.get(Number(to));
    if (target && iAmIn(groupId)) io.to(target.socketId).emit('call:signal', { from: me, data });
  });

  // Page khule tyare: mara kaya group ma call chalu che? (Join button batavva)
  socket.on('call:group-active', async (reply) => {
    if (typeof reply !== 'function') return;
    try {
      const [rows] = await db.query('SELECT group_id FROM group_members WHERE user_id = ?', [me]);
      const active = rows.filter((r) => groupCalls.get(r.group_id)?.participants.size);
      reply(
        active.map(({ group_id }) => {
          const room = groupCalls.get(group_id);
          return { group_id, type: room.type, participants: participantList(room) };
        })
      );
    } catch {
      reply([]);
    }
  });

  // Aa tab bandh thayu / net gayu -> je call ma AA tab thi hato e mathi nikli jao
  socket.on('disconnect', () => {
    inOrder(async () => {
      for (const groupId of [...groupCalls.keys()]) {
        if (iAmIn(groupId)) await removeParticipant(io, groupId, me, { hungUp: false });
      }
    });
  });
}

module.exports = registerGroupCallHandlers;
