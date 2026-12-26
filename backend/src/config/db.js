const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config();

const connectionString = process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : '';
const isSslEnabled =
  process.env.DB_SSL === 'true' ||
  (process.env.DB_SSL === undefined && connectionString.includes('sslmode=require'));

const sslConfig = isSslEnabled ? { rejectUnauthorized: false } : false;

// 同時支援 DATABASE_URL 連線字串（如 Supabase Session Pooler IPv4）與拆分的 DB/PG 環境變數
const poolConfig = connectionString
  ? {
      connectionString,
      ssl: sslConfig,
    }
  : {
      host: process.env.DB_HOST || process.env.PGHOST || 'localhost',
      port: Number(process.env.DB_PORT || process.env.PGPORT || 5432),
      user: process.env.DB_USER || process.env.PGUSER || 'postgres',
      password: process.env.DB_PASSWORD || process.env.PGPASSWORD || '',
      database: process.env.DB_NAME || process.env.PGDATABASE || 'postgres',
      ssl: sslConfig,
    };

const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]', err);
});

module.exports = {
  pool,
  /**
   * 執行參數化查詢，嚴格禁止拼接 SQL 字串以防注入攻擊
   * @param {string} text - SQL 查詢語句 (使用 $1, $2 佔位符)
   * @param {Array} [params] - 參數陣列
   */
  query: (text, params) => pool.query(text, params),
};
