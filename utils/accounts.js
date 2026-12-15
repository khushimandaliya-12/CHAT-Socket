const db = require('../config/db').promise();
const { createToken } = require('./token');

// ---------- Account na sahiyara kaam (auth + recovery controller) ----------

// Browser ne mokalvano user (password_hash kyarey nahi)
const publicUser = ({ id, username, name }) => ({ id, username, name });

// Version vadharo + aa user na BADHA socket todi nakho (bija device turant logout).
// Navo token pachho aape: aa device ne aapiye to e logged in rahe.
async function bumpVersion(req, userId, extraSql = '', extraParams = []) {
  await db.query(`UPDATE users SET ${extraSql}token_version = token_version + 1 WHERE id = ?`, [...extraParams, userId]);
  const [[row]] = await db.query('SELECT id, username, name, token_version FROM users WHERE id = ?', [userId]);
  req.app.get('io')?.in(`user_${userId}`).disconnectSockets(true);
  return { user: publicUser(row), token: createToken(row) };
}

// OTP thi sabit thayelo malik aavyo: bija koie OTP vagar aa email lakhi rakhyo hoy to tya thi kadho
async function releaseUnverifiedEmail(email) {
  await db.query('UPDATE users SET email = NULL WHERE email = ? AND email_verified_at IS NULL', [email]);
}

// UNIQUE index ni bhool -> user ne samjay evu lakhan (biji bhool hoy to null)
function duplicateError(err) {
  if (err.code !== 'ER_DUP_ENTRY') return null;
  return err.message.includes('users_email_unique')
    ? 'This email is already registered'
    : 'This username is already taken, try another';
}

module.exports = { publicUser, bumpVersion, releaseUnverifiedEmail, duplicateError };
