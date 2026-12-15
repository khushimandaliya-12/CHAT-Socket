const { serverError } = require('../utils/http');
const db = require('../config/db').promise();
const fs = require('fs');
const path = require('path');
const { loadMessage, canAccess, roomsOf } = require('../utils/messages');
const { UPLOAD_DIR, storedName } = require('../middleware/upload');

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
    serverError(res, err);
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
    serverError(res, err);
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
    serverError(res, err);
  }
}

// POST /messages/:id/view-once -> view once photo EK J VAAR: fakt receiver, pehli vaar.
// Pehla DB ma "kholayo" lakho (be tab ek sathe khole to pan ek j ne male), photo mokalo, pachhi disk parthi bhunso.
async function openViewOnce(req, res) {
  try {
    const me = req.user.id;
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid message' });
    const [[row]] = await db.query('SELECT sender_id, receiver_id, file_url, file_type FROM messages WHERE id = ? AND view_once = 1', [
      id,
    ]);
    if (!row || row.receiver_id !== me) return res.status(404).json({ error: 'Photo not found' });

    const [claim] = await db.query(
      `UPDATE messages SET viewed_at = NOW(), file_url = NULL
       WHERE id = ? AND viewed_at IS NULL AND deleted_at IS NULL AND file_url IS NOT NULL`,
      [id]
    );
    if (!claim.affectedRows) return res.status(410).json({ error: 'This photo was already opened' });

    const name = storedName(row.file_url);
    const fullPath = name && path.join(UPLOAD_DIR, name);
    const [[{ viewed_at }]] = await db.query('SELECT viewed_at FROM messages WHERE id = ?', [id]);
    req.app.get('io').to(roomsOf(row)).emit('message_updated', { id, viewed_at });
    if (!fullPath || !fs.existsSync(fullPath)) return res.status(410).json({ error: 'This photo is no longer available' });

    res.set('Cache-Control', 'no-store'); // browser cache ma pan na rahe
    res.set('X-Content-Type-Options', 'nosniff');
    res.type(row.file_type);
    res.sendFile(fullPath, () => fs.unlink(fullPath, () => {})); // mokalya pachhi (safal ke nahi) bhunso
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- Message reminder (fakt mara mate) ----------
const MAX_REMIND_DAYS = 365;

// POST /messages/:id/remind { remind_at (ISO) } -> aa message mate mane yaad apavo (juno hoy to badlay)
async function setReminder(req, res) {
  try {
    const me = req.user.id;
    const message = await loadMessage(Number(req.params.id));
    if (!(await canAccess(message, me)) || message.deleted_at) return res.status(404).json({ error: 'Message not found' });

    // Ketla second pachhi? (samay SQL ma NOW() thi, timezone no farak na nade)
    const delay = Math.round((Date.parse(req.body?.remind_at) - Date.now()) / 1000);
    if (!Number.isFinite(delay) || delay < 60) return res.status(400).json({ error: 'Pick a time at least 1 minute from now' });
    if (delay > MAX_REMIND_DAYS * 24 * 3600) return res.status(400).json({ error: `Pick a time within ${MAX_REMIND_DAYS} days` });

    await db.query(
      `INSERT INTO message_reminders (user_id, message_id, remind_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))
       ON DUPLICATE KEY UPDATE remind_at = VALUES(remind_at)`,
      [me, message.id, delay]
    );
    const [[row]] = await db.query('SELECT remind_at FROM message_reminders WHERE user_id = ? AND message_id = ?', [
      me,
      message.id,
    ]);
    res.json({ remind_at: row.remind_at });
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /messages/:id/remind -> reminder radd
async function clearReminder(req, res) {
  try {
    await db.query('DELETE FROM message_reminders WHERE user_id = ? AND message_id = ?', [req.user.id, Number(req.params.id)]);
    res.json({ remind_at: null });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /messages/:id/report { reason } -> admin ne fariyad (potana message no nahi, ek vyakti ek vaar)
async function reportMessage(req, res) {
  try {
    const me = req.user.id;
    const message = await loadMessage(Number(req.params.id));
    if (!(await canAccess(message, me)) || message.deleted_at) return res.status(404).json({ error: 'Message not found' });
    if (message.sender_id === me) return res.status(400).json({ error: "You can't report your own message" });
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    const [r] = await db.query('INSERT IGNORE INTO message_reports (message_id, reporter_id, reason) VALUES (?, ?, ?)', [
      message.id,
      me,
      reason || null,
    ]);
    if (!r.affectedRows) return res.status(409).json({ error: 'You already reported this message' });
    res.status(201).json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// GET /messages/announcement -> admin ni chalu patti (na hoy to null)
async function currentAnnouncement(req, res) {
  try {
    const [[row]] = await db.query('SELECT id, text, level FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 1');
    res.json(row || null);
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = {
  toggleStar,
  listStarred,
  messageInfo,
  openViewOnce,
  setReminder,
  clearReminder,
  reportMessage,
  currentAnnouncement,
};
