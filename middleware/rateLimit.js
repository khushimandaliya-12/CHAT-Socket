const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { normalizeUsername, normalizeEmail } = require('../utils/username');

// SURAKSHA: password andaj thi try karva (brute force) sathe bachva.
// Ek IP + ek username par 15 minute ma 10 KHOTA login. Saacho login gantari ma nathi aavto.
// Login thayelo hoy (password badlo) to username nahi, user id par gano.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${req.user?.id || normalizeUsername(req.body?.username)}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many wrong attempts. Please wait 15 minutes and try again.' },
});

// Ek IP thi ALAG ALAG username par khota login (account lock aa na pakde).
// Office ma badha no IP ek j hoy shake, etle hadd moti.
const loginIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many wrong attempts. Please wait 15 minutes and try again.' },
});

// Ek IP thi kalak ma 20 thi vadhu account / OTP ni maangni nahi (nakli account ane spam email na thay)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

// Ek EMAIL par kalak ma 5 OTP (koi na inbox ma spam na thay, ane code andaj thi try karvani tak na vadhe).
// Form ma bhool (4xx) hoy to email jato nathi, etle gantari ma nahi.
const emailCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  skipFailedRequests: true,
  keyGenerator: (req) => `email:${normalizeEmail(req.body?.email)}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many codes sent to this email. Please try again in an hour.' },
});

// Ek IP thi 15 minute ma 30 KHOTA OTP (dar code par alag 5 prayatna ni hadd utils/emailCodes.js ma che)
const codeCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many wrong codes. Please wait 15 minutes and try again.' },
});

// Code ni screen dar 4 second e "email pacho aavyo?" puchhe (2 minute = 30 vaar). Office ma badha no IP ek hoy shake.
const emailStatusLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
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

// Notification na button (Reply / Mark as read): ek IP thi minute ma 60
const pushActionLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a minute.' },
});

// Nava loko shodhva: ek user 15 minute ma 200 (type karta vachche pan shodhay che). requireAuth pachhi j.
const searchLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  keyGenerator: (req) => `search:${req.user.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many searches. Please wait 15 minutes and try again.' },
});

// Chat request: ek user kalak ma 40 (ajanya loko ne spam na thay). requireAuth pachhi j.
const contactRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  keyGenerator: (req) => `request:${req.user.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many chat requests. Please try again in an hour.' },
});

module.exports = { searchLimiter, contactRequestLimiter, pushActionLimiter, loginLimiter, loginIpLimiter, registerLimiter, emailCodeLimiter, codeCheckLimiter, emailStatusLimiter, pinLimiter };
