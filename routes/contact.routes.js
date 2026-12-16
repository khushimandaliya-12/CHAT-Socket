const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { searchLimiter, contactRequestLimiter } = require('../middleware/rateLimit');
const { getRequests, search, connectWith, deleteRequest } = require('../controllers/contact.controller');

router.use(requireAuth);

router.get('/requests', getRequests);
router.get('/search', searchLimiter, search); // naam / username thi nava loko
router.post('/:id', contactRequestLimiter, connectWith); // request moklo / accept
router.delete('/:id', deleteRequest); // na pado / pachhi khecho

module.exports = router;
