const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { pushActionLimiter } = require('../middleware/rateLimit');
const { getKey, subscribe, unsubscribe, photo, reply, markRead } = require('../controllers/push.controller');

// Phone nu notification vaapre che (login token nathi): server ni sahi kareli chitthi thi j chale
router.get('/photo/:name', photo);
router.post('/reply', pushActionLimiter, reply);
router.post('/read', pushActionLimiter, markRead);

router.use(requireAuth);

router.get('/key', getKey);
router.post('/subscribe', subscribe);
router.post('/unsubscribe', unsubscribe);

module.exports = router;
