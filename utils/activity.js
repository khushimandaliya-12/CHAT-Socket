const db = require('../config/db').promise();

// ---------- Activity log (admin panel ma dekhay) ----------
// Kone (userId), shu (action: 'login', 'login_failed', 'ban'...), vigat (detail), kya thi (ip).
// Log lakhvama bhool aave to pan mukhya kaam atakvu na joie, etle bhool fakt console ma.
async function logActivity({ userId = null, action, detail = null, ip = null }) {
  try {
    await db.query('INSERT INTO activity_logs (user_id, action, detail, ip) VALUES (?, ?, ?, ?)', [
      userId,
      String(action).slice(0, 40),
      detail ? String(detail).slice(0, 255) : null,
      ip ? String(ip).slice(0, 64) : null,
    ]);
  } catch (err) {
    console.error('❌ Activity log error:', err.message);
  }
}

// Request mathi IP (proxy / tunnel pachhal hoy to X-Forwarded-For)
const ipOf = (req) => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || null;

module.exports = { logActivity, ipOf };
