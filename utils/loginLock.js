const db = require('../config/db').promise();

// ---------- Account lock: lagataar khota password pachhi thodi vaar login bandh ----------
// DB ma che (server restart thay to pan rahe) ane IP badle to pan lage.
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

// Password tapasta PEHLA prayatna gano. Lock hoy to false.
// Ek j UPDATE ma che, etle eksathe ghani request mokli ne limit thi vadhu try na thai shake.
async function beginAttempt(userId) {
  const [result] = await db.query(
    `UPDATE users
        SET failed_logins = IF(locked_until IS NULL, failed_logins + 1, 1),
            locked_until = IF(failed_logins >= ?, NOW() + INTERVAL ? MINUTE, NULL)
      WHERE id = ? AND (locked_until IS NULL OR locked_until <= NOW())`,
    [MAX_FAILED_LOGINS, LOCK_MINUTES, userId]
  );
  return result.affectedRows > 0;
}

// Saacho password, ke admin e password reset karyo -> gantari ane lock saaf
async function clearAttempts(userId) {
  await db.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', [userId]);
}

async function isLocked(userId) {
  const [[row]] = await db.query('SELECT locked_until > NOW() AS locked FROM users WHERE id = ?', [userId]);
  return Boolean(row?.locked);
}

module.exports = { beginAttempt, clearAttempts, isLocked, LOCK_MINUTES };
