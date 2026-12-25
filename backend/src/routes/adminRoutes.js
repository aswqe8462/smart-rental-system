const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticateToken, requireRoles } = require('../middleware/auth');

// 所有 Admin 路由皆需通過 Token 驗證且角色限 ADMIN (FR-09)
router.use(authenticateToken);
router.use(requireRoles('ADMIN'));

// GET /api/v1/admin/users
router.get('/users', adminController.getUsers);

// GET /api/v1/admin/stats
router.get('/stats', adminController.getStats);

// PATCH /api/v1/admin/users/:user_id/status
router.patch('/users/:user_id/status', adminController.updateUserStatus);

module.exports = router;
