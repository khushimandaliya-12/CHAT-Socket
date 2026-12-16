const jwt = require('jsonwebtoken');

// Logout na kare tya sudhi login rahe: app khole tyare token navo thay (POST /auth/renew).
// 60 divas app kholi j na hoy to j fari login. Password badle / badhe thi logout kare to token turant amaany.
const EXPIRES_IN = '60d';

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
