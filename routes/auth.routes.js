const express = require('express');
const router = express.Router();
const { register, verifyRegistration, login, changePassword, logoutAll, renew } = require('../controllers/auth.controller');
const { requireMail, emailStatus, forgotPassword, resetPassword, changeEmail, verifyEmail } = require('../controllers/recovery.controller');
const { loginLimiter, loginIpLimiter, registerLimiter, emailCodeLimiter, codeCheckLimiter, emailStatusLimiter } = require('../middleware/rateLimit');
const { requireAuth } = require('../middleware/auth');

// Aa routes token vagar chale (login thata pehla). Limit sathe (brute force sathe bachva).
router.post('/register', registerLimiter, emailCodeLimiter, register);
router.post('/register/verify', codeCheckLimiter, verifyRegistration);
router.post('/email-status', emailStatusLimiter, emailStatus);
router.post('/login', loginIpLimiter, loginLimiter, login);

// Password bhulaya: email par code -> code + navo password
router.post('/forgot-password', requireMail, registerLimiter, emailCodeLimiter, forgotPassword);
router.post('/reset-password', requireMail, codeCheckLimiter, resetPassword);

// Login pachhi: password badlo (juno password andaj thi na try thay e mate limit) / badhe thi logout
router.post('/change-password', requireAuth, loginLimiter, changePassword);
router.post('/logout-all', requireAuth, logoutAll);
router.post('/renew', requireAuth, renew);

// Login pachhi: recovery email umero / badlo
router.post('/email', requireAuth, requireMail, loginLimiter, emailCodeLimiter, changeEmail);
router.post('/email/verify', requireAuth, codeCheckLimiter, verifyEmail);

module.exports = router;
