const express = require('express');
const router = express.Router();

const authRoutes = require('./authRoutes');
const adminRoutes = require('./adminRoutes');
const sharedMeterRoutes = require('./sharedMeterRoutes');
const roomRoutes = require('./roomRoutes');
const contractRoutes = require('./contractRoutes');
const meterReadingRoutes = require('./meterReadingRoutes');
const billRoutes = require('./billRoutes');

// 健康檢查端點
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    system: 'Smart Rental Management API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// 核心功能路由掛載 (/api/v1/*)
router.use('/auth', authRoutes);
router.use('/admin', adminRoutes);
router.use('/shared-meters', sharedMeterRoutes);
router.use('/rooms', roomRoutes);
router.use('/contracts', contractRoutes);
router.use('/meter-readings', meterReadingRoutes);
router.use('/bills', billRoutes);

module.exports = router;
