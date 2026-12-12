const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { toggleStar, listStarred, messageInfo } = require('../controllers/message.controller');

router.use(requireAuth);

router.get('/starred', listStarred); // saved (star) message
router.post('/:id/star', toggleStar);
router.get('/:id/info', messageInfo); // kone kyare vanchyo

module.exports = router;
