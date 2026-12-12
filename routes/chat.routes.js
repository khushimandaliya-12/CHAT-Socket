const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { updateSettings } = require('../controllers/chat.controller');

router.use(requireAuth);

router.put('/:type/:id/settings', updateSettings); // mute / archive

module.exports = router;
