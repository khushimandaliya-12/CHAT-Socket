const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { pushReplyLimiter } = require('../middleware/rateLimit');
const { getKey, subscribe, unsubscribe, photo, reply } = require('../controllers/push.controller');

// Phone nu notification vaapre che (login token nathi): server ni sahi kareli chitthi thi j chale
router.get('/photo/:name', photo);
router.post('/reply', pushReplyLimiter, reply);

router.use(requireAuth);

router.get('/key', getKey);
router.post('/subscribe', subscribe);
router.post('/unsubscribe', unsubscribe);

module.exports = router;
