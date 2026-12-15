const db = require('../config/db').promise();
const { loadMessage, roomsOf, isBlocked, canAccess } = require('./messages');
const { EXPIRES_SQL, getTimer } = require('./disappearing');
const { attachLinkPreview } = require('../socket/messageActions');

// ---------- Scheduled messages ("pachhi mokalo") + message reminders ----------
// Browser /chats/:type/:id/scheduled thi save kare. Server dar thoda second e joi ne
// samay aavela message sacha messages ma muki ne mokle, ane scheduled_messages mathi kadhe.
const CHECK_EVERY_MS = Number(process.env.SCHEDULE_CHECK_MS) || 15 * 1000;
const BATCH = 100;
const MAX_PENDING = 50; // ek user na ketla scheduled message baki rahi shake
const MAX_AHEAD_DAYS = 365;

// Mokalnar ni najar thi chat: private ma "samne valo", group ma group
const chatOf = (row) =>
  row.group_id ? { type: 'group', id: row.group_id } : { type: 'user', id: row.receiver_id };

// Ek scheduled row mokalo. Haju mokli shakay? (group ma member / block nathi) - nahi to mokalnar ne kaho.
async function deliver(io, row) {
  const chat = chatOf(row);
  const sender = row.sender_id;

  if (chat.type === 'group') {
    const [member] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [chat.id, sender]);
    if (!member.length) throw new Error('You are no longer in this group');
  } else if (await isBlocked(sender, chat.id)) {
    throw new Error('This user is blocked');
  }

  const online = (userId) => (io.sockets.adapter.rooms.get(`user_${userId}`)?.size || 0) > 0;
  const deliveredAt = chat.type === 'user' && online(chat.id) ? new Date() : null;
  const timer = await getTimer(chat.type, sender, chat.id);

  const [result] = await db.query(
    `INSERT INTO messages (sender_id, receiver_id, group_id, text, delivered_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ${EXPIRES_SQL})`,
    [sender, row.receiver_id, row.group_id, row.text, deliveredAt, timer, timer]
  );
  const msg = await loadMessage(result.insertId);
  io.to(roomsOf(msg)).emit('receive_message', msg);
  attachLinkPreview(io, msg);
}

// Samay aavela badha message mokalo
async function sendDue(io) {
  const [rows] = await db.query(
    'SELECT id, sender_id, receiver_id, group_id, text FROM scheduled_messages WHERE send_at <= NOW() ORDER BY send_at, id LIMIT ?',
    [BATCH]
  );
  for (const row of rows) {
    // Pehla row "laai lo" (delete). Be server/vaar ek sathe chale to pan ek j vaar mokalay.
    const [claim] = await db.query('DELETE FROM scheduled_messages WHERE id = ?', [row.id]);
    if (!claim.affectedRows) continue;

    const chat = chatOf(row);
    try {
      await deliver(io, row);
    } catch (err) {
      io.to(`user_${row.sender_id}`).emit('message_error', { error: `Scheduled message not sent: ${err.message}` });
    }
    // Mokalnar na badha tab ma "scheduled" ni yaadi taji karo
    io.to(`user_${row.sender_id}`).emit('scheduled_changed', chat);
  }
}

// ---------- Message reminders ----------
// Samay aavelo reminder user ne "reminder" event thi aapo. User online na hoy to row rahe,
// e pachho aave tyare pachhi na check ma male (offline hoy tyare reminder gum na thay).
async function sendReminders(io) {
  const [rows] = await db.query(
    'SELECT id, user_id, message_id FROM message_reminders WHERE remind_at <= NOW() ORDER BY remind_at LIMIT ?',
    [BATCH]
  );
  for (const r of rows) {
    if (!io.sockets.adapter.rooms.get(`user_${r.user_id}`)?.size) continue; // offline: pachhi
    const [claim] = await db.query('DELETE FROM message_reminders WHERE id = ?', [r.id]);
    if (!claim.affectedRows) continue;

    const message = await loadMessage(r.message_id);
    if (!message || message.deleted_at || !(await canAccess(message, r.user_id))) continue; // message gayo / group chhodyo
    io.to(`user_${r.user_id}`).emit('reminder', {
      message,
      chat: message.group_id
        ? { type: 'group', id: message.group_id }
        : { type: 'user', id: message.sender_id === r.user_id ? message.receiver_id : message.sender_id },
    });
  }
}

// Server chalu thay tyare ek vaar bolavo
function startScheduler(io) {
  const run = () =>
    Promise.all([sendDue(io), sendReminders(io)]).catch((err) => console.error('❌ Scheduler error:', err.message));
  run();
  return setInterval(run, CHECK_EVERY_MS);
}

module.exports = { startScheduler, MAX_PENDING, MAX_AHEAD_DAYS };
