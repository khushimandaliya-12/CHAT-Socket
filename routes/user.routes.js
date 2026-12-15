const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { uploadSingle, uploadImage } = require('../middleware/upload');
const { listUsers, getMessages, getMe, updateMe, setAvatar, setBlock } = require('../controllers/user.controller');
const { uploadFile } = require('../controllers/upload.controller');
const { getChatLock, setChatLockPin, verifyChatLockPin } = require('../controllers/chatLock.controller');
const { pinLimiter } = require('../middleware/rateLimit');
const { setStatus, clearStatus } = require('../controllers/status.controller');

// Aa file na BADHA routes mate login jaruri (token vagar 401 aavse)
router.use(requireAuth);

router.get('/', listUsers);
router.get('/messages/:other', getMessages);
router.post('/upload', uploadSingle, uploadFile);

// Mari profile: photo + about
router.get('/me', getMe);
router.patch('/me', updateMe);
router.post('/me/avatar', uploadImage, setAvatar);
router.delete('/me/avatar', setAvatar);

// Chat lock PIN (locked chat ni yaadi kholva)
router.get('/me/chat-lock', getChatLock);
router.put('/me/chat-lock', pinLimiter, setChatLockPin);
router.post('/me/chat-lock/verify', pinLimiter, verifyChatLockPin);

// Status + auto-reply
router.put('/me/status', setStatus);
router.delete('/me/status', clearStatus);

// Block / unblock
router.post('/:id/block', setBlock);
router.delete('/:id/block', setBlock);

module.exports = router;
