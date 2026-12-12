const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { trending, search } = require('../controllers/gif.controller');

// GIPHY proxy - login jaruri (API key browser sudhi na jaay)
router.use(requireAuth);

router.get('/trending', trending);
router.get('/search', search);

module.exports = router;
