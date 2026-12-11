const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { uploadSingle } = require('../middleware/upload');
const { listUsers, getMessages } = require('../controllers/user.controller');
const { uploadFile } = require('../controllers/upload.controller');

// Aa file na BADHA routes mate login jaruri (token vagar 401 aavse)
router.use(requireAuth);

router.get('/', listUsers);
router.get('/messages/:other', getMessages);
router.post('/upload', uploadSingle, uploadFile);

module.exports = router;
