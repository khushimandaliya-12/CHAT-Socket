const db = require('../config/db').promise();

// ---------- Account lock: lagataar khota password pachhi thodi vaar login bandh ----------
// DB ma che (server restart thay to pan rahe) ane IP badle to pan lage.
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

// Password tapasta PEHLA prayatna gano. Lock hoy to false.
// Gantari ek j UPDATE ma che, etle eksathe ghani request mokli ne limit thi vadhu try na thai shake.
// locked_until PEHLA: SET ma pachhi ni column mate MySQL navo aank vapre che ane TiDB juno. Aa kram ma banne sarkhu gane.
async function beginAttempt(userId) {
  // Lock no samay puro thayo hoy to gantari fari 0 thi
  await db.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ? AND locked_until <= NOW()', [userId]);
  const [result] = await db.query(
    `UPDATE users
        SET locked_until = IF(failed_logins + 1 >= ?, NOW() + INTERVAL ? MINUTE, NULL),
            failed_logins = failed_logins + 1
      WHERE id = ? AND locked_until IS NULL`,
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
