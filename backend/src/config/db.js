const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config();

const connectionString = process.env.DATABASE_URL;
const isSslEnabled = process.env.DB_SSL === 'true';

const pool = new Pool({
  connectionString,
  ssl: isSslEnabled ? { rejectUnauthorized: false } : false,
});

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
