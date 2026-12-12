const { verifyToken } = require('../utils/token');

// Header "Authorization: Bearer <token>" mathi token kadho
function tokenFromHeader(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

function checkToken(token, req, res, next) {
  if (!token) return res.status(401).json({ error: 'Please log in' });
  try {
    req.user = verifyToken(token); // have controller ma req.user.id vapri shakay
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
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
