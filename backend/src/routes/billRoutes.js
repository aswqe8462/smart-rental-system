const express = require('express');
const router = express.Router();
const billController = require('../controllers/billController');
const { authenticateToken, requireRoles } = require('../middleware/auth');

// 所有帳單路由均需通過 JWT 身分驗證 (未帶或無效 Token 回傳 401)
router.use(authenticateToken);

// POST /api/v1/bills/generate (FR-06, 僅限 LANDLORD)
router.post('/generate', requireRoles('LANDLORD'), billController.generateBill);

// GET /api/v1/bills (FR-07, 依角色篩選並即時更新逾期狀態)
router.get('/', billController.getBills);

// GET /api/v1/bills/:bill_id (FR-07 / TC-05 單筆帳單查詢與擁有權驗證)
router.get('/:bill_id', billController.getBillById);

// PATCH /api/v1/bills/:bill_id/pay (FR-08, 僅限該帳單承租房客 TENANT)
router.patch('/:bill_id/pay', requireRoles('TENANT'), billController.reportPayment);

// PATCH /api/v1/bills/:bill_id/verify (FR-08, 僅限該房東 LANDLORD)
router.patch('/:bill_id/verify', requireRoles('LANDLORD'), billController.verifyPayment);

module.exports = router;
