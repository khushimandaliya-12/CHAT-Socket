const { serverError } = require('../utils/http');
const db = require('../config/db').promise();
const { logActivity, ipOf } = require('../utils/activity');
const { normalizeEmail, emailError } = require('../utils/username');
const { undeliverableError } = require('../utils/emailAddress');
const { passwordError, hashPassword, checkPassword } = require('../utils/password');
const { clearAttempts } = require('../utils/loginLock');
const { mailEnabled } = require('../utils/mailer');
const { newTicket, sendCode, isUndeliverable, checkCode, useCode, INVALID_CODE } = require('../utils/emailCodes');
const { bumpVersion, releaseUnverifiedEmail, duplicateError } = require('../utils/accounts');

// Password bhulaya ane email badlo: banne email OTP thi.

// Middleware: .env ma SMTP na hoy to aa route na chale
function requireMail(req, res, next) {
  if (!mailEnabled) return res.status(503).json({ error: 'Email is not set up yet. Please ask an admin for help.' });
  next();
}

// POST /auth/forgot-password { email } -> { ticket }
// Email account no hoy ke na hoy, javab SARKHO ane turant (kona account che e khabar na pade).
async function forgotPassword(req, res) {
  const email = normalizeEmail(req.body.email);
  const error = emailError(email);
  if (error) return res.status(400).json({ error });

  const ticket = newTicket();
  res.json({ ticket });

  try {
    const [[user]] = await db.query(
      'SELECT id, username FROM users WHERE email = ? AND email_verified_at IS NOT NULL AND banned_at IS NULL',
      [email]
    );
    if (user) await sendCode({ ticket, purpose: 'reset_password', email, username: user.username, userId: user.id });
  } catch (err) {
    console.error('❌ Forgot password email error:', err.message);
  }
}

// POST /auth/reset-password { ticket, code, new_password } -> navo password, badha device logout, lock khule
async function resetPassword(req, res) {
  try {
    const password = typeof req.body.new_password === 'string' ? req.body.new_password : '';
    const weak = passwordError(password); // code no prayatna bagadya vagar pehla aa tapaso
    if (weak) return res.status(400).json({ error: weak });

    const found = await checkCode({ ticket: req.body.ticket, purpose: 'reset_password', code: req.body.code });
    if (!found) return res.status(400).json({ error: INVALID_CODE });

    // Code mokalya pachhi email badlayo hoy to juno code na chale
    const [[user]] = await db.query('SELECT id FROM users WHERE id = ? AND email = ?', [found.user_id, found.email]);
    if (!user || !(await useCode(found.id))) return res.status(400).json({ error: INVALID_CODE });

    await bumpVersion(req, user.id, 'password_hash = ?, ', [await hashPassword(password)]);
    await clearAttempts(user.id);
    logActivity({ userId: user.id, action: 'forgot_password', ip: ipOf(req) });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /auth/email { email, current_password } (login jaruri) -> nava email par code. { ticket }
// Password etla mate: khulu rahi gayelu computer vaapri ne koi recovery email na badli nakhe.
async function changeEmail(req, res) {
  try {
    const email = normalizeEmail(req.body.email);
    const error = emailError(email);
    if (error) return res.status(400).json({ error });

    const undeliverable = await undeliverableError(email);
    if (undeliverable) return res.status(400).json({ error: undeliverable });

    const [[me]] = await db.query('SELECT username, password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!(await checkPassword(String(req.body.current_password || ''), me?.password_hash))) {
      return res.status(401).json({ error: 'Current password is wrong' });
    }
    const [[taken]] = await db.query(
      'SELECT id FROM users WHERE email = ? AND email_verified_at IS NOT NULL',
      [email]
    );
    if (taken) {
      const mine = taken.id === req.user.id;
      return res.status(409).json({ error: mine ? 'This email is already verified' : 'This email is already registered' });
    }
    res.json({ ticket: await sendCode({ purpose: 'change_email', email, username: me.username, userId: req.user.id }) });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /auth/email/verify { ticket, code } (login jaruri) -> email sabit, { email }
async function verifyEmail(req, res) {
  try {
    const found = await checkCode({ ticket: req.body.ticket, purpose: 'change_email', code: req.body.code });
    if (!found || found.user_id !== req.user.id || !(await useCode(found.id))) {
      return res.status(400).json({ error: INVALID_CODE });
    }
    await releaseUnverifiedEmail(found.email);
    await db.query('UPDATE users SET email = ?, email_verified_at = NOW() WHERE id = ?', [found.email, req.user.id]);
    logActivity({ userId: req.user.id, action: 'email_verified', ip: ipOf(req) });
    res.json({ email: found.email });
  } catch (err) {
    const error = duplicateError(err);
    if (error) return res.status(409).json({ error });
    serverError(res, err);
  }
}

// POST /auth/email-status { ticket } -> { undeliverable } (code ni screen thodi thodi vaare puchhe)
async function emailStatus(req, res) {
  try {
    res.json({ undeliverable: await isUndeliverable(req.body.ticket) });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { requireMail, emailStatus, forgotPassword, resetPassword, changeEmail, verifyEmail };
