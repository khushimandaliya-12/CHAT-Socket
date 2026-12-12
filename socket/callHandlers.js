const db = require('../config/db').promise();
const { isBlocked } = require('../utils/messages');

// ---------- 1-to-1 call: chalu call ni yaadi (history lakhva mate) ----------
// key "callerId:receiverId" -> { caller, receiver, type, answeredAt }
const directCalls = new Map();
const keyOf = (a, b) => `${a}:${b}`;

// ---------- Group call: chalu group call ni yaadi (server ni memory ma) ----------
// groupCalls: { groupId: { type, startedBy, everJoined: Set, participants: Map(userId -> { name, socketId, joinedAt }) } }
const groupCalls = new Map();
const GROUP_CALL_MAX = 6; // mesh ma dar vyakti badha sathe jodaay, etle vadhu loko = vadhu load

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
const secondsSince = (t) => (t ? Math.max(0, Math.round((Date.now() - t) / 1000)) : 0);

// Call history lakho: rows = [{ user_id, peer_id, group_id, direction, type, status, duration_sec }]
// pachhi e user ne kaho "history ma navi line" (khuli history list taji thay)
async function writeLogs(io, rows) {
  if (!rows.length) return;
  try {
    await db.query(
      'INSERT INTO call_logs (user_id, peer_id, group_id, direction, type, status, duration_sec) VALUES ?',
      [rows.map((r) => [r.user_id, r.peer_id ?? null, r.group_id ?? null, r.direction, r.type, r.status, r.duration_sec || 0])]
    );
    for (const id of new Set(rows.map((r) => r.user_id))) io.to(`user_${id}`).emit('call:log-added');
  } catch (err) {
    console.error('❌ Call log error:', err.message);
  }
}

// 1-to-1 call puro: banne mate history. how = 'ended' | 'declined' | 'busy' | 'cancelled' | 'no_answer'
function finishDirect(io, call, how) {
  directCalls.delete(keyOf(call.caller, call.receiver));
  const base = { type: call.type };
  let callerStatus;
  let receiverStatus;
  let duration = 0;
  if (call.answeredAt) {
    callerStatus = receiverStatus = 'completed';
    duration = secondsSince(call.answeredAt);
  } else if (how === 'declined') {
    callerStatus = 'declined';
    receiverStatus = 'declined';
  } else if (how === 'busy') {
    callerStatus = 'busy';
    receiverStatus = 'missed';
  } else if (how === 'no_answer') {
    callerStatus = 'no_answer';
    receiverStatus = 'missed';
  } else {
    callerStatus = 'cancelled'; // ring vagti hati ne caller e kapyo
    receiverStatus = 'missed';
  }
  return writeLogs(io, [
    { ...base, user_id: call.caller, peer_id: call.receiver, direction: 'out', status: callerStatus, duration_sec: duration },
    { ...base, user_id: call.receiver, peer_id: call.caller, direction: 'in', status: receiverStatus, duration_sec: duration },
  ]);
}

// Call (voice / video) mate "signaling": be browser ne jodva mate ni vaato pahonchadvi.
// Server fakt postman che - awaaj/video server mathi NATHI jata.
function registerCallHandlers({ io, socket, me, tabCount }) {
  // samne vala na BADHA tab ne event mokalo, "kone mokalyu" (from) sathe
  const sendTo = (userId, event, data) => io.to(`user_${userId}`).emit(event, { ...data, from: me });

  // Aa user sathe no chalu 1-to-1 call (hu caller hou ke receiver)
  const directWith = (other) => directCalls.get(keyOf(me, other)) || directCalls.get(keyOf(other, me));

  // 1) Call karvo: { to: userId, type: 'audio' | 'video' }
  socket.on('call:invite', async ({ to, type } = {}, reply) => {
    const done = (r) => typeof reply === 'function' && reply(r);
    const toId = Number(to);

    if (!Number.isInteger(toId) || toId === me) return done({ error: 'Invalid user' });
    if (await isBlocked(me, toId)) return done({ error: "You can't call this user" });
    if (tabCount(toId) === 0) return done({ error: 'User is offline' });

    const callType = type === 'video' ? 'video' : 'audio';
    directCalls.set(keyOf(me, toId), { caller: me, receiver: toId, type: callType, answeredAt: null });
    sendTo(toId, 'call:incoming', { type: callType, name: socket.user.name });
    done({ ok: true });
  });

  // Mara BIJA tab (jem ke phone par upadyo to laptop) ni ring bandh karo
  const stopMyOtherTabs = (extra = {}) => socket.to(`user_${me}`).emit('call:handled', extra);

  // 2) Javab: upadyo / na upadyo / kapyo
  socket.on('call:accept', ({ to } = {}) => {
    const call = directCalls.get(keyOf(Number(to), me));
    if (call) call.answeredAt = Date.now(); // vaat ahi thi sharu (history no samay)
    sendTo(Number(to), 'call:accepted', {});
    stopMyOtherTabs();
  });
  socket.on('call:reject', ({ to, busy } = {}) => {
    const call = directCalls.get(keyOf(Number(to), me));
    if (call) finishDirect(io, call, busy ? 'busy' : 'declined');
    sendTo(Number(to), 'call:rejected', { busy: Boolean(busy) });
    if (!busy) stopMyOtherTabs(); // "busy" = aa tab biji call ma che, bija tab ring bhale vage
  });
  // reason: 'no_answer' (30 sec koi na upadyu) - baki kapyo
  socket.on('call:end', ({ to, reason } = {}) => {
    const call = directWith(Number(to));
    if (call) finishDirect(io, call, reason === 'no_answer' ? 'no_answer' : 'ended');
    sendTo(Number(to), 'call:ended', {});
  });

  // 3) WebRTC na technical sandesh (offer / answer / ice) - jem che tem aagal mokalo
  //    Group call ma data.group_id pan hoy, jethi browser jaane ke kaya call no sandesh che
  //    SURAKSHA: fakt tyare j aagal mokalo jyare banne kharekhar EK J call ma hoy.
  //    Nahi to bahar no koi "offer" mokli ne bija no awaaj/video chhupi ne sambhli shake.
  socket.on('call:signal', ({ to, data } = {}) => {
    const toId = Number(to);
    if (!Number.isInteger(toId) || !data || typeof data !== 'object') return;
    if (data.group_id) {
      const room = groupCalls.get(Number(data.group_id));
      if (!room?.participants.has(me) || !room.participants.has(toId)) return;
    } else if (!directWith(toId)) {
      return;
    }
    sendTo(toId, 'call:signal', { data });
  });

  // ======================================================================
  //  GROUP CALL (mesh: dar vyakti bija dar vyakti sathe sidho jodaay)
  //  Navo aavnar badha juna loko ne "offer" mokle; signaling upar no j call:signal.
  // ======================================================================

  // Group na badha member ne kaho: "aa group ma call chalu che, aatla loko andar che" (Join button mate)
  const broadcastState = async (groupId) => {
    const room = groupCalls.get(groupId);
    const state = { group_id: groupId, type: room?.type || null, participants: room ? participantList(room) : [] };
    for (const id of await groupMemberIds(groupId)) io.to(`user_${id}`).emit('call:group-state', state);
  };

  // Hu call mathi niklu (Leave / tab bandh) -> mari history; chhello hou to je na aavya emne "missed"
  const leaveGroupCall = async (groupId) => {
    const room = groupCalls.get(groupId);
    const mine = room?.participants.get(me);
    if (!mine) return;
    room.participants.delete(me);
    for (const id of room.participants.keys()) {
      io.to(`user_${id}`).emit('call:group-peer-left', { group_id: groupId, user_id: me });
    }
    const logs = [
      {
        user_id: me,
        group_id: groupId,
        direction: room.startedBy === me ? 'out' : 'in',
        type: room.type,
        status: 'completed',
        duration_sec: secondsSince(mine.joinedAt),
      },
    ];
    if (!room.participants.size) {
      groupCalls.delete(groupId); // chhello vyakti gayo -> call puro
      for (const id of await groupMemberIds(groupId)) {
        if (!room.everJoined.has(id)) {
          logs.push({ user_id: id, group_id: groupId, direction: 'in', type: room.type, status: 'missed' });
        }
      }
    }
    await writeLogs(io, logs);
    await broadcastState(groupId);
  };

  // Call sharu karo athva chalu call ma join thao: { group_id, type } -> reply { ok, type, participants }
  //   participants = pehlethi andar che e loko (navo aavnar emne offer mokalshe)
  socket.on('call:group-join', async ({ group_id, type } = {}, reply) => {
    const done = (r) => typeof reply === 'function' && reply(r);
    try {
      const groupId = Number(group_id);
      const group = Number.isInteger(groupId) && (await groupOf(groupId, me));
      if (!group) return done({ error: 'You are not in this group' });

      let room = groupCalls.get(groupId);
      const isNew = !room;
      if (isNew) {
        room = { type: type === 'video' ? 'video' : 'audio', startedBy: me, everJoined: new Set(), participants: new Map() };
        groupCalls.set(groupId, room);
      }
      if (room.participants.has(me)) return done({ error: 'You are already in this call (another tab)' });
      if (room.participants.size >= GROUP_CALL_MAX) return done({ error: `Group call is full (max ${GROUP_CALL_MAX})` });

      const existing = participantList(room);
      room.participants.set(me, { name: socket.user.name, socketId: socket.id, joinedAt: Date.now() });
      room.everJoined.add(me);

      // juna loko ne: "navo vyakti aavyo" (e have emne offer mokalshe)
      for (const p of existing) {
        io.to(`user_${p.id}`).emit('call:group-peer-joined', { group_id: groupId, user_id: me, name: socket.user.name });
      }
      // navo call hoy to baki na member ne ring
      if (isNew) {
        for (const id of await groupMemberIds(groupId)) {
          if (id === me) continue;
          io.to(`user_${id}`).emit('call:group-ring', {
            group_id: groupId,
            group_name: group.name,
            type: room.type,
            from: me,
            name: socket.user.name,
          });
        }
      }
      stopMyOtherTabs({ group_id: groupId }); // mara bija tab ni ring bandh
      await broadcastState(groupId);
      done({ ok: true, type: room.type, group_name: group.name, participants: existing });
    } catch (err) {
      console.error('❌ Group call error:', err.message);
      done({ error: 'Could not join the call' });
    }
  });

  socket.on('call:group-leave', ({ group_id } = {}) => {
    leaveGroupCall(Number(group_id)).catch((err) => console.error('❌ Group call leave:', err.message));
  });

  // Ring vagti hati ne "Decline" -> mara bija tab ni ring pan bandh
  socket.on('call:group-decline', ({ group_id } = {}) => stopMyOtherTabs({ group_id: Number(group_id) }));

  // Page khule tyare: mara kaya group ma call chalu che? (Join button batavva)
  socket.on('call:group-active', async (reply) => {
    if (typeof reply !== 'function') return;
    try {
      const [rows] = await db.query('SELECT group_id FROM group_members WHERE user_id = ?', [me]);
      reply(
        rows
          .filter((r) => groupCalls.has(r.group_id))
          .map((r) => {
            const room = groupCalls.get(r.group_id);
            return { group_id: r.group_id, type: room.type, participants: participantList(room) };
          })
      );
    } catch {
      reply([]);
    }
  });

  // Aa tab bandh thayu:
  //  - je group call ma AA tab thi hato e mathi nikli jao
  //  - mara badha tab gaya ane 1-to-1 call chalu hato -> samne vala ne "kapyo" + history
  socket.on('disconnect', () => {
    for (const [groupId, room] of groupCalls) {
      if (room.participants.get(me)?.socketId === socket.id) leaveGroupCall(groupId).catch(() => {});
    }
    if (tabCount(me) > 0) return;
    for (const call of [...directCalls.values()]) {
      if (call.caller !== me && call.receiver !== me) continue;
      const other = call.caller === me ? call.receiver : call.caller;
      finishDirect(io, call, 'ended');
      io.to(`user_${other}`).emit('call:ended', { from: me });
    }
  });
}

module.exports = registerCallHandlers;
