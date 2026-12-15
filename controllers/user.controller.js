const { serverError } = require('../utils/http');
const db = require('../config/db').promise(); // .promise() thi async/await vapri shakay
const { loadMessages } = require('../utils/messages');

// GET /users  -> mara sivay badha users (password_hash kyarey bahar na mokalvo), dar user sathe:
//   last_seen     = chhelle kyare online hato
//   last_message  = mara ane ena vacche no chhello message (sidebar ma preview + tick mate)
//   unread_count  = ene mane mokalela, me haju na joyela message
//   avatar_url, about = profile; blocked = me ene block karyo che?; muted / archived = mari chat setting
// Jena sathe chhelli vaat thai e sauthi upar (WhatsApp jevu).
async function listUsers(req, res) {
  try {
    const me = req.user.id;
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.avatar_url, u.about, u.last_seen,
              EXISTS(SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = u.id) AS blocked,
              COALESCE(cs.muted, 0) AS muted, COALESCE(cs.archived, 0) AS archived, COALESCE(cs.locked, 0) AS locked,
              COALESCE(dt.seconds, 0) AS disappear_seconds,
              m.id AS m_id, m.sender_id AS m_sender_id, m.text AS m_text,
              m.file_name AS m_file_name, m.file_type AS m_file_type, m.media_kind AS m_media_kind,
              m.delivered_at AS m_delivered_at, m.seen_at AS m_seen_at, m.created_at AS m_created_at,
              m.deleted_at AS m_deleted_at,
              (SELECT COUNT(*) FROM messages
                WHERE sender_id = u.id AND receiver_id = ? AND seen_at IS NULL AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)) AS unread_count
       FROM users u
       LEFT JOIN chat_settings cs ON cs.user_id = ? AND cs.chat_type = 'user' AND cs.chat_id = u.id
       LEFT JOIN disappearing_timers dt ON dt.user_low = LEAST(?, u.id) AND dt.user_high = GREATEST(?, u.id)
       LEFT JOIN messages m ON m.id = (
         SELECT id FROM messages
         WHERE ((sender_id = ? AND receiver_id = u.id) OR (sender_id = u.id AND receiver_id = ?)) AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
         ORDER BY created_at DESC, id DESC LIMIT 1
       )
       WHERE u.id <> ?
       ORDER BY m.created_at IS NULL, m.created_at DESC, u.name`,
      [me, me, me, me, me, me, me, me, me, me]
    );

    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        avatar_url: r.avatar_url,
        about: r.about,
        last_seen: r.last_seen,
        blocked: Boolean(r.blocked),
        muted: Boolean(r.muted),
        archived: Boolean(r.archived),
        locked: Boolean(r.locked),
        disappear_seconds: Number(r.disappear_seconds) || 0,
        unread_count: Number(r.unread_count) || 0,
        last_message: r.m_id
          ? {
              id: r.m_id,
              sender_id: r.m_sender_id,
              text: r.m_text,
              file_name: r.m_file_name,
              file_type: r.m_file_type,
              media_kind: r.m_media_kind || null,
              delivered_at: r.m_delivered_at,
              seen_at: r.m_seen_at,
              deleted_at: r.m_deleted_at,
              created_at: r.m_created_at,
            }
          : null,
      }))
    );
  } catch (err) {
    serverError(res, err);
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
    serverError(res, err);
  }
}

// Badha online users ne kaho ke user list (naam / photo / about) fari lave
const notifyUsersChanged = (req) => req.app.get('io').emit('users_changed');

// GET /users/me -> mari profile
async function getMe(req, res) {
  try {
    const [[me]] = await db.query('SELECT id, name, avatar_url, about FROM users WHERE id = ?', [req.user.id]);
    res.json(me);
  } catch (err) {
    serverError(res, err);
  }
}

// PATCH /users/me { about } -> "about" badlo (200 akshar sudhi)
async function updateMe(req, res) {
  try {
    const about = typeof req.body?.about === 'string' ? req.body.about.trim().slice(0, 200) : null;
    await db.query('UPDATE users SET about = ? WHERE id = ?', [about || null, req.user.id]);
    notifyUsersChanged(req);
    getMe(req, res);
  } catch (err) {
    serverError(res, err);
  }
}

// POST /users/me/avatar (form-data "file") -> profile photo badlo. DELETE /users/me/avatar -> kadho
async function setAvatar(req, res) {
  try {
    const url = req.file ? `/uploads/${req.file.filename}` : null;
    if (req.method === 'POST' && !url) return res.status(400).json({ error: 'Select a photo' });
    await db.query('UPDATE users SET avatar_url = ? WHERE id = ?', [url, req.user.id]);
    notifyUsersChanged(req);
    getMe(req, res);
  } catch (err) {
    serverError(res, err);
  }
}

// POST /users/:id/block ane DELETE /users/:id/block
async function setBlock(req, res) {
  try {
    const me = req.user.id;
    const other = Number(req.params.id);
    if (!Number.isInteger(other) || other === me) return res.status(400).json({ error: 'Invalid user' });
    if (req.method === 'POST') {
      await db.query('INSERT IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)', [me, other]);
    } else {
      await db.query('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [me, other]);
    }
    res.json({ blocked: req.method === 'POST' });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { listUsers, getMessages, getMe, updateMe, setAvatar, setBlock };
