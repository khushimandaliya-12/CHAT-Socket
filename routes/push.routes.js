const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { getKey, subscribe, unsubscribe, photo } = require('../controllers/push.controller');

router.get('/photo/:name', photo); // phone nu notification mange che (token nathi), link par server ni sahi

router.use(requireAuth);

router.get('/key', getKey);
router.post('/subscribe', subscribe);
router.post('/unsubscribe', unsubscribe);

module.exports = router;
