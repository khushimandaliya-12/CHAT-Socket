const { serverError } = require('../utils/http');
const bcrypt = require('bcrypt');
const db = require('../config/db').promise(); // .promise() thi async/await vapri shakay
const { createToken } = require('../utils/token');
const { logActivity, ipOf } = require('../utils/activity');
const { getSettings } = require('../utils/settings');

const SALT_ROUNDS = 10; // bcrypt ketlu mahenat kare. Vadhu = vadhu safe pan dhimu.

// body mathi name ane password lo ane check karo
function readBody(req) {
  const name = (req.body.name || '').trim();
  const password = req.body.password || '';
  if (!name || !password) return { error: 'Name and password are required' };
  return { name, password };
}

// POST /auth/register -> navo user banavo
async function register(req, res) {
  try {
    const { name, password, error } = readBody(req);
    if (error) return res.status(400).json({ error });
    if (!(await getSettings()).registration_open) {
      return res.status(403).json({ error: 'New registrations are closed right now' }); // admin e bandh karyu
    }
    if (name.length > 100) return res.status(400).json({ error: 'Name must be 100 characters or less' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    // Plain password kyarey DB ma nahi. Fakt hash save karvano.
    const hash = await bcrypt.hash(password, SALT_ROUNDS);

    // ? = placeholder. Kyarey value string ma direct na jodo (SQL injection thi bachva)
    const [rows] = await db.query('SELECT id, password_hash FROM users WHERE name = ?', [name]);
    let id;
    if (rows.length === 0) {
      const [result] = await db.query('INSERT INTO users (name, password_hash) VALUES (?, ?)', [name, hash]);
      id = result.insertId;
    } else if (rows[0].password_hash === null) {
      // Juno user (password vagar no, pehla na login thi banelo) -> have password set karo
      id = rows[0].id;
      await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
    } else {
      return res.status(409).json({ error: 'This name is already taken, try another' });
    }

    const user = { id, name };
    logActivity({ userId: id, action: 'register', ip: ipOf(req) });
    res.status(201).json({ user, token: createToken(user) });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /auth/login -> naam + password check karo, barabar hoy to token aapo
async function login(req, res) {
  try {
    const { name, password, error } = readBody(req);
    if (error) return res.status(400).json({ error });

    const [rows] = await db.query('SELECT id, name, password_hash, token_version, banned_at FROM users WHERE name = ?', [name]);
    const row = rows[0];

    // Naam khotu hoy ke password, banne ma EK j message. Kai khotu che e na kaho (koi naam guess na kari shake).
    const ok = row && row.password_hash && (await bcrypt.compare(password, row.password_hash));
    if (!ok) {
      logActivity({ userId: row?.id || null, action: 'login_failed', detail: name, ip: ipOf(req) });
      return res.status(401).json({ error: 'Wrong name or password' });
    }
    if (row.banned_at) return res.status(403).json({ error: 'This account has been banned' });

    logActivity({ userId: row.id, action: 'login', ip: ipOf(req) });
    const user = { id: row.id, name: row.name };
    res.json({ user, token: createToken({ ...user, token_version: row.token_version }) });
  } catch (err) {
    serverError(res, err);
  }
}

// Version vadharo + aa user na BADHA socket todi nakho (bija device turant logout).
// Aa device ne navo token aapiye, etle e logged in rahe.
async function bumpVersion(req, userId, extraSql = '', extraParams = []) {
  await db.query(`UPDATE users SET ${extraSql}token_version = token_version + 1 WHERE id = ?`, [...extraParams, userId]);
  const [[row]] = await db.query('SELECT id, name, token_version FROM users WHERE id = ?', [userId]);
  req.app.get('io')?.in(`user_${userId}`).disconnectSockets(true);
  return { user: { id: row.id, name: row.name }, token: createToken(row) };
}

// POST /auth/change-password { current_password, new_password } (login jaruri)
//   -> navo password, ane bija BADHA device mathi logout. Aa device ne navo token.
async function changePassword(req, res) {
  try {
    const current = String(req.body.current_password || '');
    const next = String(req.body.new_password || '');
    if (next.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
    if (next.length > 200) return res.status(400).json({ error: 'New password is too long' });
    if (current === next) return res.status(400).json({ error: 'New password must be different' });

    const [[row]] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const ok = row?.password_hash && (await bcrypt.compare(current, row.password_hash));
    if (!ok) return res.status(401).json({ error: 'Current password is wrong' });

    const hash = await bcrypt.hash(next, SALT_ROUNDS);
    res.json(await bumpVersion(req, req.user.id, 'password_hash = ?, ', [hash]));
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

module.exports = { register, login, changePassword, logoutAll };
