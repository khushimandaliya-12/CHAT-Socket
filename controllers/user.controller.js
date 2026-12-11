const db = require('../config/db').promise(); // .promise() thi async/await vapri shakay
const { loadMessages } = require('../utils/messages');

// GET /users  -> mara sivay badha users (password_hash kyarey bahar na mokalvo), dar user sathe:
//   last_seen     = chhelle kyare online hato
//   last_message  = mara ane ena vacche no chhello message (sidebar ma preview + tick mate)
//   unread_count  = ene mane mokalela, me haju na joyela message
// Jena sathe chhelli vaat thai e sauthi upar (WhatsApp jevu).
async function listUsers(req, res) {
  try {
    const me = req.user.id;
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.last_seen,
              m.id AS m_id, m.sender_id AS m_sender_id, m.text AS m_text,
              m.file_name AS m_file_name, m.file_type AS m_file_type,
              m.delivered_at AS m_delivered_at, m.seen_at AS m_seen_at, m.created_at AS m_created_at,
              m.deleted_at AS m_deleted_at,
              (SELECT COUNT(*) FROM messages
                WHERE sender_id = u.id AND receiver_id = ? AND seen_at IS NULL) AS unread_count
       FROM users u
       LEFT JOIN messages m ON m.id = (
         SELECT id FROM messages
         WHERE (sender_id = ? AND receiver_id = u.id) OR (sender_id = u.id AND receiver_id = ?)
         ORDER BY created_at DESC, id DESC LIMIT 1
       )
       WHERE u.id <> ?
       ORDER BY m.created_at IS NULL, m.created_at DESC, u.name`,
      [me, me, me, me]
    );

    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        last_seen: r.last_seen,
        unread_count: Number(r.unread_count) || 0,
        last_message: r.m_id
          ? {
              id: r.m_id,
              sender_id: r.m_sender_id,
              text: r.m_text,
              file_name: r.m_file_name,
              file_type: r.m_file_type,
              delivered_at: r.m_delivered_at,
              seen_at: r.m_seen_at,
              deleted_at: r.m_deleted_at,
              created_at: r.m_created_at,
            }
          : null,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /users/messages/:other  -> mara ane :other vacche na juna message (chat history)
// "Hu kon chhu" URL thi nahi, TOKEN thi (req.user.id). Etle koi bija ni chat vanchi na shake.
async function getMessages(req, res) {
  try {
    const me = req.user.id;
    const other = req.params.other;
    // ? = placeholder. Kyarey value string ma direct na jodo (SQL injection thi bachva)
    // reply, reactions, edit/delete ni vigat sathe; "mara mate delete" vala nahi
    const rows = await loadMessages(
      '(m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)',
      [me, other, other, me],
      me
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { listUsers, getMessages };
