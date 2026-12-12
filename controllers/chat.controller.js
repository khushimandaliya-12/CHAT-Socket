const { serverError } = require('../utils/http');
const db = require('../config/db').promise();

// PUT /chats/:type/:id/settings { muted?, archived? } -> mari chat setting badlo
//   type = 'user' (samne vala user nu id) athva 'group' (group id, member hova joie)
async function updateSettings(req, res) {
  try {
    const me = req.user.id;
    const type = req.params.type;
    const chatId = Number(req.params.id);
    if (!['user', 'group'].includes(type) || !Number.isInteger(chatId)) {
      return res.status(400).json({ error: 'Invalid chat' });
    }
    if (type === 'group') {
      const [rows] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [chatId, me]);
      if (!rows.length) return res.status(403).json({ error: 'You are not in this group' });
    }

    const [[current]] = await db.query(
      'SELECT muted, archived FROM chat_settings WHERE user_id = ? AND chat_type = ? AND chat_id = ?',
      [me, type, chatId]
    );
    const muted = typeof req.body?.muted === 'boolean' ? req.body.muted : Boolean(current?.muted);
    const archived = typeof req.body?.archived === 'boolean' ? req.body.archived : Boolean(current?.archived);

    await db.query(
      `INSERT INTO chat_settings (user_id, chat_type, chat_id, muted, archived) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE muted = VALUES(muted), archived = VALUES(archived)`,
      [me, type, chatId, muted, archived]
    );
    res.json({ muted, archived });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { updateSettings };
