const db = require('../config/db').promise();
const { loadMessage, canAccess } = require('../utils/messages');

// POST /messages/:id/star -> star karo / hatavo (toggle). Javab: { starred }
async function toggleStar(req, res) {
  try {
    const me = req.user.id;
    const message = await loadMessage(Number(req.params.id));
    if (!(await canAccess(message, me)) || message.deleted_at) return res.status(404).json({ error: 'Message not found' });

    const [result] = await db.query('DELETE FROM message_stars WHERE user_id = ? AND message_id = ?', [me, message.id]);
    if (result.affectedRows) return res.json({ starred: false });
    await db.query('INSERT INTO message_stars (user_id, message_id) VALUES (?, ?)', [me, message.id]);
    res.json({ starred: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /messages/starred -> mara badha starred message (navo upar), kai chat no che e sathe
async function listStarred(req, res) {
  try {
    const me = req.user.id;
    const [rows] = await db.query(
      `SELECT m.id, m.sender_id, su.name AS sender_name, m.receiver_id, m.group_id, m.text,
              m.file_name, m.file_type, m.created_at, s.created_at AS starred_at,
              g.name AS group_name, ou.id AS other_id, ou.name AS other_name
       FROM message_stars s
       JOIN messages m ON m.id = s.message_id
       JOIN users su ON su.id = m.sender_id
       LEFT JOIN chat_groups g ON g.id = m.group_id
       LEFT JOIN users ou ON ou.id = IF(m.sender_id = ?, m.receiver_id, m.sender_id) AND m.group_id IS NULL
       WHERE s.user_id = ? AND m.deleted_at IS NULL
         AND m.id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
         AND (m.group_id IS NULL OR m.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?))
       ORDER BY s.created_at DESC`,
      [me, me, me, me]
    );
    res.json(
      rows.map((r) => ({
        ...r,
        chat: r.group_id
          ? { type: 'group', id: r.group_id, name: r.group_name }
          : { type: 'user', id: r.other_id, name: r.other_name },
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /messages/:id/info -> fakt MARA message nu: kyare pahonchyo / kone kyare vanchyo
//   private: { type: 'user', sent_at, delivered_at, seen_at }
//   group:   { type: 'group', sent_at, read: [{ id, name, read_at }], unread: [{ id, name }] }
async function messageInfo(req, res) {
  try {
    const me = req.user.id;
    const message = await loadMessage(Number(req.params.id));
    if (!message || message.sender_id !== me) return res.status(404).json({ error: 'Message not found' });

    if (!message.group_id) {
      return res.json({
        type: 'user',
        sent_at: message.created_at,
        delivered_at: message.delivered_at,
        seen_at: message.seen_at,
      });
    }
    const [members] = await db.query(
      `SELECT u.id, u.name, u.avatar_url, r.read_at
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       LEFT JOIN message_reads r ON r.message_id = ? AND r.user_id = u.id
       WHERE gm.group_id = ? AND gm.user_id <> ?
       ORDER BY r.read_at IS NULL, r.read_at, u.name`,
      [message.id, message.group_id, me]
    );
    res.json({
      type: 'group',
      sent_at: message.created_at,
      read: members.filter((m) => m.read_at),
      unread: members.filter((m) => !m.read_at).map(({ id, name, avatar_url }) => ({ id, name, avatar_url })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { toggleStar, listStarred, messageInfo };
