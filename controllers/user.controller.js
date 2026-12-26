const { serverError } = require('../utils/http');
const { readSounds, pickSounds } = require('../utils/sounds');
const db = require('../config/db').promise(); // .promise() thi async/await vapri shakay
const { loadMessages } = require('../utils/messages');
const { ACTIVE_STATUS_SQL } = require('../utils/status');
const { removeRequest } = require('../utils/contacts');

// Naam ni chhabi: group na sathi mate pan aatlu j
const cardOf = (r) => ({
  id: r.id,
  username: r.username, // be jan nu naam sarkhu hoy to @username thi farak pade (email bija ne nahi)
  name: r.name,
  nickname: r.nickname, // me rakhelu naam (fakt mane male)
  avatar_url: r.avatar_url,
  contact: Boolean(r.contact),
});

// Contact ni chat: setting, status ane chhello message
const chatOf = (r) => ({
  about: r.about,
  last_seen: r.last_seen,
  status_emoji: r.status_emoji, // 😊 chalu status (puro thayo hoy to null)
  status_text: r.status_text,
  status_until: r.status_until, // aa samay pachhi browser pan chhupave
  birthday_day: r.birthday_day, // 🎂 "12-25" (mahino-divas; varsh bija ne nahi)
  birthday_today: Boolean(r.birthday_today),
  blocked: Boolean(r.blocked),
  muted: Boolean(r.muted),
  archived: Boolean(r.archived),
  locked: Boolean(r.locked),
  hidden: Boolean(r.hidden), // me list mathi kadhi: fakt search ma dekhay
  ...pickSounds(r), // aa chat nu alag sound (null = default)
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
});

// GET /users  -> mara contact (password_hash kyarey bahar na mokalvo), dar user sathe:
//   contact       = true: chat list ma aave. false: fakt mara group ma che, etle naam / photo j (baki mahiti nahi)
//   last_seen     = chhelle kyare online hato
//   last_message  = mara ane ena vacche no chhello message (sidebar ma preview + tick mate)
//   unread_count  = ene mane mokalela, me haju na joyela message
//   avatar_url, about = profile; blocked = me ene block karyo che?; muted / archived = mari chat setting
// Jena sathe chhelli vaat thai e sauthi upar (WhatsApp jevu).
// "latest" alag table tarike: TiDB (live) JOIN ... ON ni andar SELECT nathi leto.
async function listUsers(req, res) {
  try {
    const me = req.user.id;
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.name, u.avatar_url, u.about, u.last_seen,
              IF(${ACTIVE_STATUS_SQL}, u.status_emoji, NULL) AS status_emoji,
              IF(${ACTIVE_STATUS_SQL}, u.status_text, NULL) AS status_text,
              IF(${ACTIVE_STATUS_SQL}, u.status_until, NULL) AS status_until,
              DATE_FORMAT(u.birthday, '%m-%d') AS birthday_day,
              (MONTH(u.birthday) = MONTH(CURDATE()) AND DAY(u.birthday) = DAY(CURDATE())) AS birthday_today,
              EXISTS(SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = u.id) AS blocked,
              c.id IS NOT NULL AS contact, COALESCE(cs.muted, 0) AS muted, COALESCE(cs.archived, 0) AS archived, COALESCE(cs.locked, 0) AS locked, COALESCE(cs.hidden, 0) AS hidden, cs.message_sound, cs.voice_sound, cs.video_sound, cs.nickname,
              COALESCE(dt.seconds, 0) AS disappear_seconds,
              m.id AS m_id, m.sender_id AS m_sender_id, m.text AS m_text,
              m.file_name AS m_file_name, m.file_type AS m_file_type, m.media_kind AS m_media_kind,
              m.delivered_at AS m_delivered_at, m.seen_at AS m_seen_at, m.created_at AS m_created_at,
              m.deleted_at AS m_deleted_at,
              (SELECT COUNT(*) FROM messages
                WHERE sender_id = u.id AND receiver_id = ? AND seen_at IS NULL AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)) AS unread_count
       FROM users u
       LEFT JOIN contacts c ON c.user_low = LEAST(?, u.id) AND c.user_high = GREATEST(?, u.id) AND c.accepted_at IS NOT NULL
       LEFT JOIN chat_settings cs ON cs.user_id = ? AND cs.chat_type = 'user' AND cs.chat_id = u.id
       LEFT JOIN disappearing_timers dt ON dt.user_low = LEAST(?, u.id) AND dt.user_high = GREATEST(?, u.id)
       LEFT JOIN (
         SELECT id, other_id, ROW_NUMBER() OVER (PARTITION BY other_id ORDER BY created_at DESC, id DESC) AS position
         FROM (SELECT id, created_at, IF(sender_id = ?, receiver_id, sender_id) AS other_id FROM messages
               WHERE (sender_id = ? OR receiver_id = ?) AND receiver_id IS NOT NULL
                 AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)) mine
       ) latest ON latest.other_id = u.id AND latest.position = 1
       LEFT JOIN messages m ON m.id = latest.id
       WHERE u.id <> ?
         AND (c.id IS NOT NULL OR u.id IN (SELECT mate.user_id FROM group_members mine
                                           JOIN group_members mate ON mate.group_id = mine.group_id WHERE mine.user_id = ?))
       ORDER BY m.created_at IS NULL, m.created_at DESC, u.name`,
      Array(14).fill(me)
    );

    res.json(
      rows.map((r) => ({
        ...cardOf(r),
        ...(r.contact && chatOf(r)),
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
    const [[me]] = await db.query(
      `SELECT u.id, u.username, u.name, u.email, u.email_verified_at IS NOT NULL AS email_verified, u.role, u.avatar_url, u.about, u.auto_reply, u.message_sound, u.voice_sound, u.video_sound, DATE_FORMAT(u.birthday, '%Y-%m-%d') AS birthday,
              IF(${ACTIVE_STATUS_SQL}, u.status_emoji, NULL) AS status_emoji,
              IF(${ACTIVE_STATUS_SQL}, u.status_text, NULL) AS status_text,
              IF(${ACTIVE_STATUS_SQL}, u.status_until, NULL) AS status_until
       FROM users u WHERE u.id = ?`,
      [req.user.id]
    );
    res.json({ ...me, email_verified: Boolean(me.email_verified) });
  } catch (err) {
    serverError(res, err);
  }
}

// PATCH /users/me { about?, birthday?, message_sound?, voice_sound?, video_sound? } -> aavelu j badlo. about 200 akshar sudhi,
// birthday = "YYYY-MM-DD" (bhutkaal ni tarikh) athva null (kadho)
async function updateMe(req, res) {
  try {
    const sets = [];
    const params = [];
    if ('about' in (req.body || {})) {
      const about = typeof req.body.about === 'string' ? req.body.about.trim().slice(0, 200) : '';
      sets.push('about = ?');
      params.push(about || null);
    }
    if ('birthday' in (req.body || {})) {
      const b = req.body.birthday;
      const valid = typeof b === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b) && !Number.isNaN(Date.parse(b)) && new Date(b) < new Date();
      if (b && !valid) return res.status(400).json({ error: 'Pick a valid birthday' });
      sets.push('birthday = ?');
      params.push(b || null);
    }
    const { changes, error } = readSounds(req.body);
    if (error) return res.status(400).json({ error });
    for (const [field, value] of Object.entries(changes)) {
      sets.push(`${field} = ?`);
      params.push(value);
    }
    if (sets.length) await db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, req.user.id]);
    notifyUsersChanged(req);
    await getMe(req, res);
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
      // Emni sathe ni baki chat request pan jay
      if (await removeRequest(me, other)) req.app.get('io').to([`user_${me}`, `user_${other}`]).emit('contacts_changed');
    } else {
      await db.query('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [me, other]);
    }
    res.json({ blocked: req.method === 'POST' });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { listUsers, getMessages, getMe, updateMe, setAvatar, setBlock };
