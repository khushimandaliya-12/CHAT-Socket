const express = require('express');
const router = express.Router();
const { register, login, changePassword, logoutAll } = require('../controllers/auth.controller');
const { loginLimiter, registerLimiter } = require('../middleware/rateLimit');
const { requireAuth } = require('../middleware/auth');

// Aa routes token vagar chale (login thata pehla). Limit sathe (brute force sathe bachva).
router.post('/register', registerLimiter, register);
router.post('/login', loginLimiter, login);

// Login pachhi: password badlo (juno password andaj thi na try thay e mate limit) / badhe thi logout
router.post('/change-password', requireAuth, loginLimiter, changePassword);
router.post('/logout-all', requireAuth, logoutAll);

module.exports = router;
