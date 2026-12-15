const crypto = require('crypto');
const db = require('../config/db').promise();
const { sendCodeEmail } = require('./mailer');
const { watchBounce } = require('./bounces');

// ---------- Email OTP ----------
// Dar code ek "ticket" sathe bandhayelo che (browser pase rahe). Etle bijo koi e j email thi
// register sharu kare to pan tamara code thi ENU account na bane.
const CODE_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;
const INVALID_CODE = 'Wrong or expired code. Check it or request a new one.';

const newTicket = () => crypto.randomBytes(16).toString('hex');

// 6 ank fakt 10 lakh hoy che, etle sado hash nahi: server na secret sathe (DB leak thay to pan code na khule)
const hashCode = (ticket, code) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET).update(`email-code:${ticket}:${code}`).digest('hex');

// Code banavo, DB ma hash mukko ane email karo. Email na jaay to error throw thay.
async function sendCode({ ticket = newTicket(), purpose, email, username, userId = null, payload = null }) {
  const code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
  await db.query('DELETE FROM email_codes WHERE expires_at <= NOW()'); // juna code saaf
  await db.query(
    `INSERT INTO email_codes (id, purpose, email, user_id, payload, code_hash, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? MINUTE)`,
    [ticket, purpose, email, userId, payload && JSON.stringify(payload), hashCode(ticket, code), CODE_MINUTES]
  );
  try {
    await sendCodeEmail({ to: email, code, purpose, username, minutes: CODE_MINUTES });
  } catch (err) {
    err.publicMessage = "Couldn't send the email. Please check the address or try again later.";
    throw err;
  }
  // Forgot password ma nahi: email sabit thayelo j hoy, ane javab thi account che ke nahi e khabar na padvi joie
  if (purpose !== 'reset_password') watchBounce(ticket, email);
  return ticket;
}

// Aa ticket no email "Address not found" thai ne pacho aavyo?
async function isUndeliverable(ticket) {
  if (typeof ticket !== 'string') return false;
  const [[row]] = await db.query('SELECT undeliverable FROM email_codes WHERE id = ?', [ticket]);
  return Boolean(row?.undeliverable);
}

// Code tapaso. Saacho hoy to row, nahi to null. Prayatna PEHLA ganay (eksathe ghani request thi vadhu try na thay).
async function checkCode({ ticket, purpose, code }) {
  if (typeof ticket !== 'string' || typeof code !== 'string') return null;
  const [counted] = await db.query(
    'UPDATE email_codes SET attempts = attempts + 1 WHERE id = ? AND purpose = ? AND attempts < ? AND expires_at > NOW()',
    [ticket, purpose, MAX_CODE_ATTEMPTS]
  );
  if (!counted.affectedRows) return null;
  const [[row]] = await db.query('SELECT id, email, user_id, payload, code_hash FROM email_codes WHERE id = ?', [ticket]);
  if (!row) return null;
  const same = crypto.timingSafeEqual(Buffer.from(hashCode(ticket, code.trim())), Buffer.from(row.code_hash));
  return same ? { ...row, payload: row.payload && JSON.parse(row.payload) } : null;
}

// Code ek j vaar chale: kaam karta pehla vaapri nakho. false = bija request e vaapri lidho.
async function useCode(ticket) {
  const [result] = await db.query('DELETE FROM email_codes WHERE id = ?', [ticket]);
  return result.affectedRows > 0;
}

module.exports = { newTicket, sendCode, isUndeliverable, checkCode, useCode, INVALID_CODE };
