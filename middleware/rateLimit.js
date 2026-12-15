const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// SURAKSHA: password andaj thi try karva (brute force) sathe bachva.
// Ek IP + ek naam par 15 minute ma 10 KHOTA login. Saacho login gantari ma nathi aavto.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.name || '').trim().toLowerCase()}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many wrong attempts. Please wait 15 minutes and try again.' },
});

// Ek IP thi kalak ma 10 thi vadhu account nahi (nakli account no dhagalo na thay)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many accounts created. Please try again later.' },
});

// Chat lock PIN: ek user 15 minute ma 10 KHOTA PIN (4 ank no PIN andaj thi na kholi shakay).
// requireAuth pachhi j vaparvo (req.user joie).
const pinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `pin:${req.user.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many wrong PINs. Please wait 15 minutes and try again.' },
});

module.exports = { loginLimiter, registerLimiter, pinLimiter };
