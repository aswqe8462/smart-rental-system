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

// PUT /api/v1/meter-readings/:reading_id (未出帳抄表修改度數與選填重傳照片)
router.put('/:reading_id', handleSingleUpload('meter_photo'), meterReadingController.updateMeterReading);

// DELETE /api/v1/meter-readings/:reading_id (未出帳抄表收回刪除)
router.delete('/:reading_id', meterReadingController.deleteMeterReading);

module.exports = router;
