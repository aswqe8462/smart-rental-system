const express = require('express');
const router = express.Router();
const roomController = require('../controllers/roomController');
const { authenticateToken, requireRoles } = require('../middleware/auth');

// 房間與公電分攤路由僅限房東 (LANDLORD) 操作
router.use(authenticateToken);
router.use(requireRoles('LANDLORD'));

// POST /api/v1/rooms (FR-03)
router.post('/', roomController.createRoom);

// GET /api/v1/rooms
router.get('/', roomController.getRooms);

module.exports = router;
