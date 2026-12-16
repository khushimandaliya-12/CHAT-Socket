const { serverError } = require('../utils/http');
const db = require('../config/db').promise(); // .promise() thi async/await vapri shakay
const { createToken } = require('../utils/token');
const { logActivity, ipOf } = require('../utils/activity');
const { getSettings } = require('../utils/settings');
const { cleanText, normalizeUsername, normalizeEmail, usernameError, emailError } = require('../utils/username');
const { undeliverableError } = require('../utils/emailAddress');
const { passwordError, hashPassword, checkPassword } = require('../utils/password');
const { beginAttempt, clearAttempts, isLocked, LOCK_MINUTES } = require('../utils/loginLock');
const { mailEnabled } = require('../utils/mailer');
const { sendCode, checkCode, useCode, INVALID_CODE } = require('../utils/emailCodes');
const { publicUser, bumpVersion, releaseUnverifiedEmail, duplicateError } = require('../utils/accounts');

const LOCKED_MESSAGE = `Too many wrong attempts. This account is locked, try again in ${LOCK_MINUTES} minutes.`;
const CLOSED_MESSAGE = 'New registrations are closed right now'; // admin e bandh karyu

// Register nu form tapaso: { name, username, email, password } athva { error }
function readRegistration(body) {
  const name = cleanText(body.name);
  const username = normalizeUsername(body.username);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!name) return { error: 'Full name is required' };
  if (name.length > 100) return { error: 'Name must be 100 characters or less' };
  const error = usernameError(username) || emailError(email) || passwordError(password);
  return error ? { error } : { name, username, email, password };
}

// User banavo ane login karavo. Username / email pehlethi hoy to DB no UNIQUE index roke
// (be jan eksathe register kare to pan) -> duplicateError
async function createUser(req, { name, username, email, password_hash }, verified) {
  if (verified) await releaseUnverifiedEmail(email);
  const [result] = await db.query(
    `INSERT INTO users (username, name, email, password_hash, email_verified_at) VALUES (?, ?, ?, ?, ${verified ? 'NOW()' : 'NULL'})`,
    [username, name, email, password_hash]
  );
  const user = { id: result.insertId, username, name };
  logActivity({ userId: user.id, action: 'register', detail: `@${username}`, ip: ipOf(req) });
  return { user, token: createToken(user) };
}

// POST /auth/register { name, username, email, password }
//   -> email par code jaay ane { ticket } male; user haju NATHI banyo (verifyRegistration ma bane)
//   -> .env ma SMTP na hoy to OTP vagar sidho user bane: { user, token }
async function register(req, res) {
  try {
    const { name, username, email, password, error } = readRegistration(req.body);
    if (error) return res.status(400).json({ error });
    if (!(await getSettings()).registration_open) return res.status(403).json({ error: CLOSED_MESSAGE });

    const undeliverable = await undeliverableError(email);
    if (undeliverable) return res.status(400).json({ error: undeliverable });

    // Plain password kyarey DB ma nahi. Fakt hash save karvano.
    const account = { name, username, email, password_hash: await hashPassword(password) };
    if (!mailEnabled) return res.status(201).json(await createUser(req, account, false));

    // Code mokalta pehla j kahi do ke username / email lewai gayo che
    const [taken] = await db.query(
      'SELECT username FROM users WHERE username = ? OR (email = ? AND email_verified_at IS NOT NULL)',
      [username, email]
    );
    if (taken.length) {
      const sameName = taken.some((u) => u.username === username);
      return res.status(409).json({
        error: sameName ? 'This username is already taken, try another' : 'This email is already registered',
      });
    }
    res.json({ ticket: await sendCode({ purpose: 'register', email, username, payload: account }) });
  } catch (err) {
    const error = duplicateError(err);
    if (error) return res.status(409).json({ error });
    serverError(res, err);
  }
}

// POST /auth/register/verify { ticket, code } -> code sacho to user bane ane login thay
async function verifyRegistration(req, res) {
  try {
    const found = await checkCode({ ticket: req.body.ticket, purpose: 'register', code: req.body.code });
    if (!found) return res.status(400).json({ error: INVALID_CODE });
    if (!(await getSettings()).registration_open) return res.status(403).json({ error: CLOSED_MESSAGE });
    if (!(await useCode(found.id))) return res.status(400).json({ error: INVALID_CODE });
    res.status(201).json(await createUser(req, found.payload, true));
  } catch (err) {
    const error = duplicateError(err);
    if (error) return res.status(409).json({ error });
    serverError(res, err);
  }
}

// POST /auth/login { username, password } -> barabar hoy to token aapo
async function login(req, res) {
  try {
    const username = normalizeUsername(req.body.username);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });

    const [[row]] = await db.query(
      'SELECT id, username, name, password_hash, token_version, banned_at FROM users WHERE username = ?',
      [username]
    );
    if (row && !(await beginAttempt(row.id))) return res.status(429).json({ error: LOCKED_MESSAGE });

    // Username khotu hoy ke password, banne ma EK j message. Kai khotu che e na kaho.
    if (!(await checkPassword(password, row?.password_hash))) {
      const locked = row ? await isLocked(row.id) : false;
      const action = locked ? 'account_locked' : 'login_failed';
      logActivity({ userId: row?.id || null, action, detail: username, ip: ipOf(req) });
      if (locked) return res.status(429).json({ error: LOCKED_MESSAGE });
      return res.status(401).json({ error: 'Wrong username or password' });
    }
    await clearAttempts(row.id);
    if (row.banned_at) return res.status(403).json({ error: 'This account has been banned' });

    logActivity({ userId: row.id, action: 'login', ip: ipOf(req) });
    res.json({ user: publicUser(row), token: createToken(row) });
  } catch (err) {
    serverError(res, err);
  }
}



// POST /auth/change-password { current_password, new_password } (login jaruri)
//   -> navo password, ane bija BADHA device mathi logout. Aa device ne navo token.
async function changePassword(req, res) {
  try {
    const current = String(req.body.current_password || '');
    const next = String(req.body.new_password || '');
    if (current === next) return res.status(400).json({ error: 'New password must be different' });

    const [[row]] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const error = passwordError(next);
    if (error) return res.status(400).json({ error });
    if (!(await checkPassword(current, row?.password_hash))) {
      return res.status(401).json({ error: 'Current password is wrong' });
    }

    res.json(await bumpVersion(req, req.user.id, 'password_hash = ?, ', [await hashPassword(next)]));
  } catch (err) {
    serverError(res, err);
  }
}

// POST /auth/logout-all -> bija BADHA device mathi logout (password badlya vagar). Aa device ne navo token.
async function logoutAll(req, res) {
  try {
    res.json(await bumpVersion(req, req.user.id));
  } catch (err) {
    serverError(res, err);
  }
}

// POST /auth/renew -> navo token (app kholti vakhte), jethi vaparta raho tya sudhi login puru na thay
async function renew(req, res) {
  try {
    const [[row]] = await db.query('SELECT id, username, name, token_version FROM users WHERE id = ?', [req.user.id]);
    res.json({ user: publicUser(row), token: createToken(row) });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { register, verifyRegistration, login, changePassword, logoutAll, renew };
