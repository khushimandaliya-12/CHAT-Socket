const express = require('express');
const router = express.Router();
const { requireAuthOrQuery } = require('../middleware/auth');
const { serveFile } = require('../controllers/file.controller');

// GET /uploads/:name?token=...  -> chat ni file (login + permission jaruri)
router.get('/:name', requireAuthOrQuery, serveFile);

module.exports = router;
