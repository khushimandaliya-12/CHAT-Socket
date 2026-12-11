const { verifyToken } = require('../utils/token');

// Express middleware: header "Authorization: Bearer <token>" vagar aagal javanu nahi
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Login karo' });

  try {
    req.user = verifyToken(token); // have controller ma req.user.id vapri shakay
    next();
  } catch {
    res.status(401).json({ error: 'Session puro thayo, fari login karo' });
  }
}

module.exports = { requireAuth };
