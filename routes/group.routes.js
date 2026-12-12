const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { uploadImage } = require('../middleware/upload');
const g = require('../controllers/group.controller');

// Badha group routes mate login jaruri
router.use(requireAuth);

router.get('/', g.listGroups);
router.post('/', g.createGroup);
router.get('/:id/messages', g.getGroupMessages);
router.post('/:id/leave', g.leaveGroup);

// Admin na kaam
router.patch('/:id', g.renameGroup);
router.post('/:id/avatar', uploadImage, g.setGroupAvatar);
router.delete('/:id/avatar', g.setGroupAvatar);
router.post('/:id/members', g.addMembers);
router.delete('/:id/members/:userId', g.removeMember);
router.patch('/:id/members/:userId', g.setMemberRole);

module.exports = router;
