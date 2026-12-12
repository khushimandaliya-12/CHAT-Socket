const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { uploadSticker } = require('../middleware/upload');
const { listStickers, addSticker, deleteSticker } = require('../controllers/sticker.controller');

// Mara saved sticker - badha routes mate login jaruri
router.use(requireAuth);

router.get('/', listStickers);
router.post('/', uploadSticker, addSticker);
router.delete('/:id', deleteSticker);

module.exports = router;
