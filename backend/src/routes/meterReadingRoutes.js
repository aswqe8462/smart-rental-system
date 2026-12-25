const express = require('express');
const router = express.Router();
const meterReadingController = require('../controllers/meterReadingController');
const { authenticateToken } = require('../middleware/auth');
const { handleSingleUpload } = require('../middleware/upload');

// 所有抄表路由均需通過身分驗證
router.use(authenticateToken);

// POST /api/v1/meter-readings (FR-05, 表單接收 meter_photo 單檔上傳)
router.post('/', handleSingleUpload('meter_photo'), meterReadingController.createMeterReading);

// GET /api/v1/meter-readings (依身分查歷史抄表與照片)
router.get('/', meterReadingController.getMeterReadings);

module.exports = router;
