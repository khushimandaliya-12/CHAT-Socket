const { serverError } = require('../utils/http');
const db = require('../config/db').promise();

const MAX_TEXT = 80;
const MAX_EMOJI = 16;
const MAX_AUTO_REPLY = 200;
const MAX_MINUTES = 7 * 24 * 60; // vadhu ma vadhu 7 divas

const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// PUT /users/me/status { emoji, text, minutes (null = jate na jaay), auto_reply (null = nahi) }
// Samay SQL ma NOW() thi gannay. Badha ne "users_changed" (list ma taju status).
async function setStatus(req, res) {
  try {
    const emoji = clean(req.body?.emoji, MAX_EMOJI);
    const text = clean(req.body?.text, MAX_TEXT);
    if (!emoji && !text) return res.status(400).json({ error: 'Write a status or pick an emoji' });
    const autoReply = clean(req.body?.auto_reply, MAX_AUTO_REPLY);

    const minutes = req.body?.minutes == null ? null : Number(req.body.minutes);
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES)) {
      return res.status(400).json({ error: 'Invalid duration' });
    }

    await db.query(
      `UPDATE users SET status_emoji = ?, status_text = ?, auto_reply = ?,
              status_until = IF(? IS NULL, NULL, DATE_ADD(NOW(), INTERVAL ? MINUTE))
       WHERE id = ?`,
      [emoji || null, text || null, autoReply || null, minutes, minutes, req.user.id]
    );
    req.app.get('io').emit('users_changed');
    const [[row]] = await db.query('SELECT status_emoji, status_text, status_until, auto_reply FROM users WHERE id = ?', [
      req.user.id,
    ]);
    res.json(row);
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /users/me/status -> status ane auto-reply kadho
async function clearStatus(req, res) {
  try {
    await db.query(
      'UPDATE users SET status_emoji = NULL, status_text = NULL, status_until = NULL, auto_reply = NULL WHERE id = ?',
      [req.user.id]
    );
    req.app.get('io').emit('users_changed');
    res.json({ status_emoji: null, status_text: null, status_until: null, auto_reply: null });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { setStatus, clearStatus };
