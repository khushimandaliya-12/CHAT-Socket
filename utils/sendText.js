const db = require('../config/db').promise();
const { loadMessage, roomsOf } = require('./messages');
const { chatRefusal, showChat } = require('./contacts');
const { EXPIRES_SQL, getTimer } = require('./disappearing');
const { notifyMessage } = require('./push');
const { attachLinkPreview } = require('../socket/messageActions');

// User ne batavi shakay evu karan (publicMessage); DB jevi bhool ma e na hoy
const refused = (reason) => Object.assign(new Error(reason), { publicMessage: reason });

// Sadu lakhan server pote mokle: scheduled message ane notification mathi reply.
//   chat = { type: 'user' | 'group', id }. Mokli na shakay (block / group chhodyu) to Error.
async function sendText(io, { senderId, chat, text }) {
  const isGroup = chat.type === 'group';
  if (isGroup) {
    const [member] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [chat.id, senderId]);
    if (!member.length) throw refused('You are no longer in this group');
  } else {
    const reason = await chatRefusal(senderId, chat.id);
    if (reason) throw refused(reason);
  }

  const online = (io.sockets.adapter.rooms.get(`user_${chat.id}`)?.size || 0) > 0;
  const deliveredAt = !isGroup && online ? new Date() : null;
  const timer = await getTimer(chat.type, senderId, chat.id);
  const [result] = await db.query(
    `INSERT INTO messages (sender_id, receiver_id, group_id, text, delivered_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ${EXPIRES_SQL})`,
    [senderId, isGroup ? null : chat.id, isGroup ? chat.id : null, text, deliveredAt, timer, timer]
  );
  if (!isGroup) await showChat(senderId, chat.id);
  const msg = await loadMessage(result.insertId);
  io.to(roomsOf(msg)).emit('receive_message', msg);
  notifyMessage(msg);
  attachLinkPreview(io, msg);
  return msg;
}

module.exports = { sendText };
