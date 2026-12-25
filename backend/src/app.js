const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config();

const apiRoutes = require('./routes');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

// 安全與基礎中介層
app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// 根路徑 API 前綴統一為 /api/v1 (嚴格遵守規格書規範)
app.use('/api/v1', apiRoutes);

// 404 處置
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `找不到請求的路徑: ${req.method} ${req.originalUrl}`,
  });
});

// 全域錯誤處理
app.use(errorHandler);

module.exports = app;
