const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { listGroups, createGroup, getGroupMessages, leaveGroup } = require('../controllers/group.controller');

// Badha group routes mate login jaruri
router.use(requireAuth);

router.get('/', listGroups);
router.post('/', createGroup);
router.get('/:id/messages', getGroupMessages);
router.post('/:id/leave', leaveGroup);

module.exports = router;
