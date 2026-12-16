const db = require('../config/db').promise();
const { loadMessage } = require('./messages');
const { notifyMessage } = require('./push');
const { EXPIRES_SQL, getTimer } = require('./disappearing');

// ---------- Status + auto-reply ----------
// Status "chalu" che? (emoji ke text hoy, ane samay puro na thayo hoy). SQL ma "u." alias joie.
const ACTIVE_STATUS_SQL = '((u.status_emoji IS NOT NULL OR u.status_text IS NOT NULL) AND (u.status_until IS NULL OR u.status_until > NOW()))';

// Auto-reply ek j vyakti ne vaar-vaar na jaay: ek jodi (mokalnar -> busy user) ne kalak ma ek vaar
const AUTO_REPLY_COOLDOWN_MS = 60 * 60 * 1000;
const lastAutoReply = new Map(); // "busyId:fromId" -> samay

// fromId e busyId ne message mokalyo. busyId no status chalu hoy ane auto-reply lakhyo hoy
// to busyId taraf thi jate javab mokalo (is_auto_reply = 1). Block check bolavnar kare.
async function maybeAutoReply(io, fromId, busyId) {
  const key = `${busyId}:${fromId}`;
  if (Date.now() - (lastAutoReply.get(key) || 0) < AUTO_REPLY_COOLDOWN_MS) return;

  const [[user]] = await db.query(`SELECT u.auto_reply FROM users u WHERE u.id = ? AND ${ACTIVE_STATUS_SQL}`, [busyId]);
  if (!user?.auto_reply) return;
  lastAutoReply.set(key, Date.now());

  const online = (io.sockets.adapter.rooms.get(`user_${fromId}`)?.size || 0) > 0;
  const timer = await getTimer('user', busyId, fromId);
  const [result] = await db.query(
    `INSERT INTO messages (sender_id, receiver_id, text, is_auto_reply, delivered_at, expires_at)
     VALUES (?, ?, ?, 1, ?, ${EXPIRES_SQL})`,
    [busyId, fromId, user.auto_reply, online ? new Date() : null, timer, timer]
  );
  const msg = await loadMessage(result.insertId);
  io.to([`user_${fromId}`, `user_${busyId}`]).emit('receive_message', msg);
  notifyMessage(msg);
}

module.exports = { ACTIVE_STATUS_SQL, maybeAutoReply };
