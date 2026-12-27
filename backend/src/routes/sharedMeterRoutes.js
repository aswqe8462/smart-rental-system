const express = require('express');
const router = express.Router();
const sharedMeterController = require('../controllers/sharedMeterController');
const { authenticateToken, requireRoles } = require('../middleware/auth');

// 公用電表路由僅限房東 (LANDLORD) 操作
router.use(authenticateToken);
router.use(requireRoles('LANDLORD'));

// POST /api/v1/shared-meters
router.post('/', sharedMeterController.createSharedMeter);

// GET /api/v1/shared-meters
router.get('/', sharedMeterController.getSharedMeters);

// PUT /api/v1/shared-meters/:shared_meter_id (編輯公用電表名稱與說明)
router.put('/:shared_meter_id', sharedMeterController.updateSharedMeter);

module.exports = router;
