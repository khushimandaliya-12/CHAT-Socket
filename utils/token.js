const jwt = require('jsonwebtoken');

const EXPIRES_IN = '1d'; // token ketla samay chale

// Token banavo (login/register pachhi). Andar fakt id, name ane v (token_version), password kyarey nahi.
// v DB na users.token_version jetlu hovu joie; password badle tyare DB ma vadhe -> juna token amaany.
function createToken(user) {
  return jwt.sign({ id: user.id, name: user.name, v: user.token_version || 0 }, process.env.JWT_SECRET, {
    expiresIn: EXPIRES_IN,
  });
}

// Token check karo. Barabar hoy to { id, name } aape, nahi to error throw kare.
function verifyToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

module.exports = { createToken, verifyToken };
