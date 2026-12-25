const express = require('express');
const router = express.Router();
const contractController = require('../controllers/contractController');
const { authenticateToken, requireRoles } = require('../middleware/auth');

// 所有合約路由均需通過身分驗證
router.use(authenticateToken);

// POST /api/v1/contracts (FR-04, 僅限 LANDLORD)
router.post('/', requireRoles('LANDLORD'), contractController.createContract);

// GET /api/v1/contracts (房東查名下、房客查自己、管理員查全部)
router.get('/', contractController.getContracts);

// PATCH /api/v1/contracts/:contract_id/terminate (僅限所屬 LANDLORD)
router.patch('/:contract_id/terminate', requireRoles('LANDLORD'), contractController.terminateContract);

module.exports = router;
