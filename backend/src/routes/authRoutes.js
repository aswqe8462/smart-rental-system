const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');

// POST /api/v1/auth/register (FR-01)
router.post('/register', authController.register);

// POST /api/v1/auth/login (FR-02)
router.post('/login', authController.login);

// GET /api/v1/auth/me (取得當前登入者資訊)
router.get('/me', authenticateToken, authController.getMe);

module.exports = router;
