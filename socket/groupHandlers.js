const db = require('../config/db').promise();
const { loadMessage } = require('../utils/messages');
const { cleanReplyId } = require('./messageActions');

// Group chat na socket event. socket/index.js dar navi connection par aa function bolave.
//   io, socket = socket.io, me = token mathi user id, checkFile = file details check karva
function registerGroupHandlers({ io, socket, me, checkFile }) {
  const room = (groupId) => `group_${groupId}`;

  // Aa user DB pramane aa group no member che?
  const isMember = async (groupId) => {
    const [rows] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, me]);
    return rows.length > 0;
  };

  // 1) Connect thata j mara badha group na room ma jodo (group_7 ...)
  db.query('SELECT group_id FROM group_members WHERE user_id = ?', [me])
    .then(([rows]) => rows.forEach((r) => socket.join(room(r.group_id))))
    .catch((err) => console.error('❌ Group join error:', err.message));

  // 2) Group message: { group_id, text, file?, reply_to_id? }
  socket.on('group_message', async ({ group_id, text, file, reply_to_id } = {}) => {
    try {
      const groupId = Number(group_id);
      if (!Number.isInteger(groupId) || !(await isMember(groupId))) return; // member nathi to mokli na shake
      const cleanText = typeof text === 'string' ? text.trim() : '';
      const cleanFile = checkFile(file, me);
      if (!cleanText && !cleanFile) return;
      const replyToId = await cleanReplyId(reply_to_id, { groupId });

      const [result] = await db.query(
        `INSERT INTO messages (sender_id, group_id, reply_to_id, text, file_url, file_name, file_type, file_size)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          me,
          groupId,
          replyToId,
          cleanText,
          cleanFile?.file_url ?? null,
          cleanFile?.file_name ?? null,
          cleanFile?.file_type ?? null,
          cleanFile?.file_size ?? null,
        ]
      );
      io.to(room(groupId)).emit('receive_message', await loadMessage(result.insertId));
    } catch (err) {
      console.error('❌ Group message error:', err.message);
    }
  });

  // 3) Group vanchyo: { group_id } -> maru "chhellu joyelu message" aagal vadharo.
  //    Badha members e joi lidhu hoy to mokalnar ne blue ✓✓ dekhay.
  socket.on('mark_group_read', async ({ group_id } = {}) => {
    try {
      const groupId = Number(group_id);
      if (!Number.isInteger(groupId)) return;
      const [[last]] = await db.query('SELECT MAX(id) AS id FROM messages WHERE group_id = ?', [groupId]);
      if (!last?.id) return;
      const [result] = await db.query(
        `UPDATE group_members SET last_read_message_id = ?
         WHERE group_id = ? AND user_id = ? AND (last_read_message_id IS NULL OR last_read_message_id < ?)`,
        [last.id, groupId, me, last.id]
      );
      if (result.affectedRows) {
        io.to(room(groupId)).emit('group_read', { group_id: groupId, user_id: me, last_read_message_id: last.id });
      }
    } catch (err) {
      console.error('❌ Group read error:', err.message);
    }
  });

  // 4) Group ma typing: { group_id, typing } -> mara sivay group na badha ne
  //    Room ma hoy etle j member (group chhode tyare room mathi nikali devay che)
  socket.on('group_typing', ({ group_id, typing } = {}) => {
    const groupId = Number(group_id);
    if (!Number.isInteger(groupId) || !socket.rooms.has(room(groupId))) return;
    socket.to(room(groupId)).emit('typing', { user_id: me, group_id: groupId, typing: Boolean(typing) });
  });
}

module.exports = registerGroupHandlers;
