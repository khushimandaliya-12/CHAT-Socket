const bcrypt = require('bcrypt');
const { serverError } = require('../utils/http');
const db = require('../config/db').promise();

// ---------- Chat lock (PIN) ----------
// PIN DB ma bcrypt hash tarike (password jem). Locked chat ni yaadi PIN sacho hoy tyare j browser khole.
const SALT_ROUNDS = 10;
const PIN_RE = /^\d{4,6}$/; // 4 thi 6 ank

const pinHashOf = async (userId) => {
  const [[row]] = await db.query('SELECT chat_lock_pin_hash FROM users WHERE id = ?', [userId]);
  return row?.chat_lock_pin_hash || null;
};

// GET /users/me/chat-lock -> { has_pin }
async function getChatLock(req, res) {
  try {
    res.json({ has_pin: Boolean(await pinHashOf(req.user.id)) });
  } catch (err) {
    serverError(res, err);
  }
}

// PUT /users/me/chat-lock { pin, current_pin? } -> PIN banavo / badlo (juno hoy to e pehla sacho joie)
async function setChatLockPin(req, res) {
  try {
    const me = req.user.id;
    const pin = String(req.body?.pin ?? '');
    if (!PIN_RE.test(pin)) return res.status(400).json({ error: 'PIN must be 4 to 6 digits' });

    const current = await pinHashOf(me);
    if (current && !(await bcrypt.compare(String(req.body?.current_pin ?? ''), current))) {
      return res.status(403).json({ error: 'Current PIN is wrong' });
    }
    await db.query('UPDATE users SET chat_lock_pin_hash = ? WHERE id = ?', [await bcrypt.hash(pin, SALT_ROUNDS), me]);
    res.json({ has_pin: true });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /users/me/chat-lock/verify { pin } -> { ok: true } athva 403 (khota PIN ni maryada: middleware/rateLimit.js)
async function verifyChatLockPin(req, res) {
  try {
    const hash = await pinHashOf(req.user.id);
    if (!hash) return res.status(400).json({ error: 'Set a chat lock PIN first' });
    if (!(await bcrypt.compare(String(req.body?.pin ?? ''), hash))) return res.status(403).json({ error: 'Wrong PIN' });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { getChatLock, setChatLockPin, verifyChatLockPin, pinHashOf };
