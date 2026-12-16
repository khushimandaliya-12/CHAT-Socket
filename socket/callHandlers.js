const { isBlocked } = require('../utils/messages');
const { secondsSince, writeLogs } = require('../utils/callLogs');
const { canReach, notifyCall } = require('../utils/push');

// ---------- 1-to-1 call: chalu call ni yaadi (history lakhva mate) ----------
// key "callerId:receiverId" -> { caller, callerName, receiver, type, answeredAt, awayTimer }
const directCalls = new Map();
const RETURN_WAIT_MS = 20000; // vaat chalu hati ne refresh karyu / net gayu: aatlo samay pacha aavva ni raah
const keyOf = (a, b) => `${a}:${b}`;

// 1-to-1 call puro: banne mate history. how = 'ended' | 'declined' | 'busy' | 'cancelled' | 'no_answer'
function finishDirect(io, call, how) {
  clearTimeout(call.awayTimer);
  directCalls.delete(keyOf(call.caller, call.receiver));
  // Ring vagi pan upadyo nahi: phone par "Incoming call" ni jagya e "Missed call"
  if (!call.answeredAt && how !== 'declined' && how !== 'busy') {
    notifyCall(call.receiver, { chat: { type: 'user', id: call.caller }, title: call.callerName, type: call.type, missed: true });
  }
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

// 1-to-1 call (group call: groupCallHandlers.js)
// Call (voice / video) mate "signaling": be browser ne jodva mate ni vaato pahonchadvi.
// Server fakt postman che - awaaj/video server mathi NATHI jata.
function registerCallHandlers({ io, socket, me, tabCount }) {
  // samne vala na BADHA tab ne event mokalo, "kone mokalyu" (from) sathe
  const sendTo = (userId, event, data) => io.to(`user_${userId}`).emit(event, { ...data, from: me });

  // Aa user sathe no chalu 1-to-1 call (hu caller hou ke receiver)
  const directWith = (other) => directCalls.get(keyOf(me, other)) || directCalls.get(keyOf(other, me));

  // Notification par tap kari ne app kholi: haju ring vagti hoy e call aa tab ma batavo
  for (const call of directCalls.values()) {
    if (call.receiver === me && !call.answeredAt) {
      socket.emit('call:incoming', { from: call.caller, type: call.type, name: call.callerName });
    }
  }

  // 1) Call karvo: { to: userId, type: 'audio' | 'video' }
  socket.on('call:invite', async ({ to, type } = {}, reply) => {
    const done = (r) => typeof reply === 'function' && reply(r);
    const toId = Number(to);

    if (!Number.isInteger(toId) || toId === me) return done({ error: 'Invalid user' });
    if (await isBlocked(me, toId)) return done({ error: "You can't call this user" });
    // Page bandh hoy pan phone par notification jai shake to ring vagva do
    if (tabCount(toId) === 0 && !(await canReach(toId))) return done({ error: 'User is offline' });

    const callType = type === 'video' ? 'video' : 'audio';
    directCalls.set(keyOf(me, toId), { caller: me, callerName: socket.user.name, receiver: toId, type: callType, answeredAt: null });
    sendTo(toId, 'call:incoming', { type: callType, name: socket.user.name });
    notifyCall(toId, { chat: { type: 'user', id: me }, title: socket.user.name, type: callType });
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

  // Refresh pachhi / net pachhu aavyu: e j call chalu rakho. { to, reload } -> { ok } athva { error }
  //   reload = maru junu jodan gayu, hu navo offer mokalish
  socket.on('call:resume', ({ to, reload } = {}, reply) => {
    const done = (r) => typeof reply === 'function' && reply(r);
    const call = directWith(Number(to));
    if (!call?.answeredAt) return done({ error: 'Call ended' });
    clearTimeout(call.awayTimer);
    if (reload) sendTo(Number(to), 'call:peer-resumed', {});
    done({ ok: true });
  });

  // 3) WebRTC na technical sandesh (offer / answer / ice) - jem che tem aagal mokalo
  //    SURAKSHA: fakt tyare j aagal mokalo jyare banne kharekhar EK J call ma hoy.
  //    Nahi to bahar no koi "offer" mokli ne bija no awaaj/video chhupi ne sambhli shake.
  socket.on('call:signal', ({ to, data } = {}) => {
    const toId = Number(to);
    if (!Number.isInteger(toId) || !data || typeof data !== 'object' || data.group_id) return;
    if (!directWith(toId)) return;
    sendTo(toId, 'call:signal', { data });
  });

  // Mara badha tab gaya: ring vagti hati to turant puro; vaat chalu hati to thodi raah (refresh hoy shake)
  socket.on('disconnect', () => {
    if (tabCount(me) > 0) return;
    for (const call of [...directCalls.values()]) {
      if (call.caller !== me && call.receiver !== me) continue;
      const other = call.caller === me ? call.receiver : call.caller;
      const finish = () => {
        finishDirect(io, call, 'ended');
        io.to(`user_${other}`).emit('call:ended', { from: me });
      };
      clearTimeout(call.awayTimer);
      if (call.answeredAt) call.awayTimer = setTimeout(finish, RETURN_WAIT_MS);
      else finish();
    }
  });
}

module.exports = registerCallHandlers;
