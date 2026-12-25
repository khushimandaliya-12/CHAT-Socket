const bcrypt = require('bcrypt');
const { serverError } = require('../utils/http');
const db = require('../config/db').promise();

// ---------- Chat lock (PIN) ----------
// PIN DB ma bcrypt hash tarike (password jem). Locked chat ni yaadi PIN sacho hoy tyare j browser khole.
const SALT_ROUNDS = 10;
// Ank, akshar ke nishan, 4 thi 20 (frontend utils/chatLock.js jetlu j). 20 thi vadhu nahi: bcrypt fakt pehla 72 byte jue che.
const PIN_MIN = 4;
const PIN_MAX = 20;
const cleanPin = (value) => String(value ?? '').trim();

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
    const pin = cleanPin(req.body?.pin);
    if (pin.length < PIN_MIN || pin.length > PIN_MAX) {
      return res.status(400).json({ error: `PIN must be ${PIN_MIN} to ${PIN_MAX} characters` });
    }

    const current = await pinHashOf(me);
    if (current && !(await bcrypt.compare(cleanPin(req.body?.current_pin), current))) {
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
    if (!(await bcrypt.compare(cleanPin(req.body?.pin), hash))) return res.status(403).json({ error: 'Wrong PIN' });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { getChatLock, setChatLockPin, verifyChatLockPin, pinHashOf };
