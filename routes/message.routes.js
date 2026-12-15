const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const m = require('../controllers/message.controller');

router.use(requireAuth);

router.get('/starred', m.listStarred); // saved (star) message
router.get('/announcement', m.currentAnnouncement); // admin ni chalu patti
router.post('/:id/star', m.toggleStar);
router.get('/:id/info', m.messageInfo); // kone kyare vanchyo
router.post('/:id/view-once', m.openViewOnce); // view once photo ek j vaar
router.post('/:id/remind', m.setReminder); // mane yaad apavo
router.delete('/:id/remind', m.clearReminder);
router.post('/:id/report', m.reportMessage); // admin ne fariyad

module.exports = router;
