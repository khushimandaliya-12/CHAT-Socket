const db = require('../config/db').promise();
const { verifyToken } = require('../utils/token');

// Header "Authorization: Bearer <token>" mathi token kadho
function tokenFromHeader(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

async function checkToken(token, req, res, next) {
  if (!token) return res.status(401).json({ error: 'Please log in' });
  try {
    req.user = verifyToken(token); // have controller ma req.user.id vapri shakay
  } catch {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }
  // SURAKSHA: token saacho hoy pan user DELETE thai gayo hoy, athva password badlayo hoy to aagal nahi
  try {
    const [rows] = await db.query('SELECT token_version, banned_at, role FROM users WHERE id = ?', [req.user.id]);
    if (!rows.length) return res.status(401).json({ error: 'Account not found, please log in again' });
    if (rows[0].banned_at) return res.status(401).json({ error: 'Your account has been banned' }); // admin e ban karyo
    req.user.role = rows[0].role; // admin route (middleware/admin.js) mate
    // password badlayo / badhe thi logout -> juno token amaany
    if ((req.user.v || 0) !== rows[0].token_version) {
      return res.status(401).json({ error: 'You were logged out. Please log in again.' });
    }
  } catch (err) {
    console.error('❌ Auth check error:', err.message);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
  next();
}

// Express middleware: header "Authorization: Bearer <token>" vagar aagal javanu nahi
function requireAuth(req, res, next) {
  checkToken(tokenFromHeader(req), req, res, next);
}

// File mate: <img src> / <video src> / download link header nathi mokli shakta,
// etle "?token=..." pan chale. Fakt file vala route ma j vaparvu.
function requireAuthOrQuery(req, res, next) {
  checkToken(tokenFromHeader(req) || req.query.token, req, res, next);
}

module.exports = { requireAuth, requireAuthOrQuery };
