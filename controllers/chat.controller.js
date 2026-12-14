const { serverError } = require('../utils/http');
const db = require('../config/db').promise();

// URL na :type / :id thi chat oolkho ane adhikar tapaso.
//   type = 'user' (samne vala user nu id) athva 'group' (group id, member hova joie)
// Barabar na hoy to javab mokli ne null aape.
async function resolveChat(req, res) {
  const me = req.user.id;
  const type = req.params.type;
  const id = Number(req.params.id);
  if (!['user', 'group'].includes(type) || !Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid chat' });
    return null;
  }
  if (type === 'group') {
    const [rows] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [id, me]);
    if (!rows.length) {
      res.status(403).json({ error: 'You are not in this group' });
      return null;
    }
  }
  return { me, type, id };
}

// PUT /chats/:type/:id/settings { muted?, archived? } -> mari chat setting badlo
async function updateSettings(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    const { me, type, id } = chat;

    const [[current]] = await db.query(
      'SELECT muted, archived FROM chat_settings WHERE user_id = ? AND chat_type = ? AND chat_id = ?',
      [me, type, id]
    );
    const muted = typeof req.body?.muted === 'boolean' ? req.body.muted : Boolean(current?.muted);
    const archived = typeof req.body?.archived === 'boolean' ? req.body.archived : Boolean(current?.archived);

    await db.query(
      `INSERT INTO chat_settings (user_id, chat_type, chat_id, muted, archived) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE muted = VALUES(muted), archived = VALUES(archived)`,
      [me, type, id, muted, archived]
    );
    res.json({ muted, archived });
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /chats/:type/:id/messages -> "Clear chat": aa chat na badha message FAKT MARA mate chhupavo.
// Samne vala / bija members pase message rahe. ("Mara mate delete" jevu j, message_hidden ma.)
async function clearChat(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    const { me, type, id } = chat;

    const [where, params] =
      type === 'group'
        ? ['group_id = ?', [id]]
        : ['(sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)', [me, id, id, me]];
    const [result] = await db.query(
      `INSERT IGNORE INTO message_hidden (message_id, user_id)
       SELECT id, ? FROM messages WHERE ${where}`,
      [me, ...params]
    );

    // Mara bija tab pan saaf thay
    req.app.get('io').to(`user_${me}`).emit('chat_cleared', { type, id });
    res.json({ cleared: result.affectedRows });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { updateSettings, clearChat };
