const express = require('express');
const router = express.Router();
const { register, login } = require('../controllers/auth.controller');

// Aa routes token vagar chale (login thata pehla)
router.post('/register', register);
router.post('/login', login);

module.exports = router;
