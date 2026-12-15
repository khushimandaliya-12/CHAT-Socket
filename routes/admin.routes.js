const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');
const a = require('../controllers/admin.controller');

// Badha admin route: login + admin role (server par DB thi tapas)
router.use(requireAuth, requireAdmin);

router.get('/stats', a.stats); // 1) dashboard

router.get('/users', a.listUsers); // 2) users
router.post('/users/:id/ban', a.setBan);
router.post('/users/:id/unban', a.setBan);
router.post('/users/:id/logout-all', a.logoutUser);
router.post('/users/:id/reset-password', a.resetPassword);
router.patch('/users/:id/role', a.setRole);

router.get('/groups', a.listGroups); // 3) groups
router.delete('/groups/:id', a.deleteGroup);

router.get('/reports', a.listReports); // 4) reports
router.post('/reports/:id/resolve', a.resolveReport);

router.post('/announcement', a.createAnnouncement); // 5) announcement
router.delete('/announcement', a.clearAnnouncement);

router.get('/files', a.listFiles); // 6) files
router.post('/files/cleanup', a.cleanupFiles);

router.get('/logs', a.listLogs); // 7) activity log

router.get('/settings', a.getAppSettings); // 8) settings
router.put('/settings', a.saveAppSettings);

module.exports = router;
