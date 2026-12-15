const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const c = require('../controllers/chat.controller');

router.use(requireAuth);

router.delete('/scheduled/:id', c.cancelScheduled); // maro scheduled message radd (":type" vala route pehla)
router.put('/:type/:id/settings', c.updateSettings); // mute / archive
router.delete('/:type/:id/messages', c.clearChat); // clear chat (fakt mara mate)
router.put('/:type/:id/disappearing', c.setDisappearing); // disappearing messages timer (aakhi chat mate)
router.get('/:type/:id/scheduled', c.listScheduled); // aa chat na mara scheduled message
router.post('/:type/:id/scheduled', c.createScheduled); // pachhi mokalo

module.exports = router;
