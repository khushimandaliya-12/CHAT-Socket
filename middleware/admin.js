// Admin panel na route mate: requireAuth PACHHI vaparvu (e req.user.role DB mathi bhare che).
// Role server par DB thi j tapasay, browser kahe e par bharoso nahi.
function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  next();
}

module.exports = { requireAdmin };
