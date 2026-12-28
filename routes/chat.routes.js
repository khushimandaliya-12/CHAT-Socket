const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const c = require('../controllers/chat.controller');

router.use(requireAuth);

router.delete('/scheduled/:id', c.cancelScheduled); // maro scheduled message radd (":type" vala route pehla)
router.put('/:type/:id/settings', c.updateSettings); // mute / archive
router.get('/:type/:id/pinned', c.listPinned); // pin karela message
router.get('/:type/:id/media', c.listMedia); // photo / audio / file vala message
router.get('/:type/:id/search', c.searchChat); // chat ma lakhan shodho
router.delete('/:type/:id/messages', c.clearChat); // clear chat (fakt mara mate)
router.put('/:type/:id/disappearing', c.setDisappearing); // disappearing messages timer (aakhi chat mate)
router.get('/:type/:id/scheduled', c.listScheduled); // aa chat na mara scheduled message
router.post('/:type/:id/scheduled', c.createScheduled); // pachhi mokalo

module.exports = router;
