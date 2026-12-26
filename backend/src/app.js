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

/**
 * 解析 CLIENT_ORIGIN 環境變數：
 * - 支援以逗號分隔設定多個允許來源
 * - 自動去除前後空白與尾端斜線，避免雲端部署設定差異導致 CORS 誤擋
 */
function parseAllowedOrigins(rawOrigin) {
  const source = rawOrigin && rawOrigin.trim() ? rawOrigin : 'http://localhost:5173';
  return source
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

const allowedOrigins = parseAllowedOrigins(process.env.CLIENT_ORIGIN);

// 安全與基礎中介層
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // 允許無 Origin 標頭的請求（例如 Render 健康檢查、curl、伺服器探測）
      if (!origin) {
        return callback(null, true);
      }
      const normalizedOrigin = origin.trim().replace(/\/+$/, '');
      if (allowedOrigins.includes('*') || allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }
      const corsError = new Error(`CORS 拒絕未授權之來源: ${origin}`);
      corsError.statusCode = 403;
      return callback(corsError);
    },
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
