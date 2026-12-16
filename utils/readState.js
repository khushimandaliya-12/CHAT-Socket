const db = require('../config/db').promise();

// "Vanchelu" karvu: chat kholi (socket) athva notification mathi javab aapyo (push.controller) tyare.

// Private: other e MANE mokalela message seen -> other ne blue ✓✓
async function markSeen(io, me, otherId) {
  const [rows] = await db.query(
    'SELECT id, sender_id FROM messages WHERE sender_id = ? AND receiver_id = ? AND seen_at IS NULL',
    [otherId, me]
  );
  if (!rows.length) return;
  const seenAt = new Date();
  const ids = rows.map((r) => r.id);
  await db.query('UPDATE messages SET seen_at = ?, delivered_at = COALESCE(delivered_at, ?) WHERE id IN (?)', [seenAt, seenAt, ids]);
  io.to(`user_${otherId}`).emit('messages_status', { ids, delivered_at: seenAt, seen_at: seenAt });
}

// Group: maru "chhellu joyelu message" aagal vadharo
async function markGroupRead(io, me, groupId) {
  const [[last]] = await db.query('SELECT MAX(id) AS id FROM messages WHERE group_id = ?', [groupId]);
  if (!last?.id) return;
  // Message info mate: bija na je message haju na vanchya hoy e badha "vanchya" tarike nondho (samay sathe)
  await db.query(
    `INSERT IGNORE INTO message_reads (message_id, user_id)
     SELECT m.id, ? FROM messages m
     JOIN group_members gm ON gm.group_id = m.group_id AND gm.user_id = ?
     WHERE m.group_id = ? AND m.sender_id <> ? AND m.id > COALESCE(gm.last_read_message_id, 0)`,
    [me, me, groupId, me]
  );
  const [result] = await db.query(
    `UPDATE group_members SET last_read_message_id = ?
     WHERE group_id = ? AND user_id = ? AND (last_read_message_id IS NULL OR last_read_message_id < ?)`,
    [last.id, groupId, me, last.id]
  );
  if (result.affectedRows) {
    io.to(`group_${groupId}`).emit('group_read', { group_id: groupId, user_id: me, last_read_message_id: last.id });
  }
}

module.exports = { markSeen, markGroupRead };
