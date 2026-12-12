const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { listCalls, deleteCall, clearCalls } = require('../controllers/call.controller');

// Mari call history - badha routes mate login jaruri
router.use(requireAuth);

router.get('/', listCalls);
router.delete('/', clearCalls);
router.delete('/:id', deleteCall);

module.exports = router;
