const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { updateSettings, clearChat, setDisappearing } = require('../controllers/chat.controller');

router.use(requireAuth);

router.put('/:type/:id/settings', updateSettings); // mute / archive
router.delete('/:type/:id/messages', clearChat); // clear chat (fakt mara mate)
router.put('/:type/:id/disappearing', setDisappearing); // disappearing messages timer (aakhi chat mate)

module.exports = router;
