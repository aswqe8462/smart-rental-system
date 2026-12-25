/**
 * db/seed_admin.js
 * 獨立腳本：使用 bcryptjs (10 rounds) 產生管理者密碼雜湊，並透過參數化查詢寫入 Users 資料表。
 * 執行方式：
 *   node db/seed_admin.js
 *   或在 backend/ 下執行 npm run seed:admin
 */

const path = require('path');

// 確保能夠引用 backend 目錄下的 node_modules
const backendNodeModules = path.resolve(__dirname, '../backend/node_modules');
if (!module.paths.includes(backendNodeModules)) {
  module.paths.unshift(backendNodeModules);
}

const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../backend/.env') });

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@smartrental.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin123!';
const ADMIN_NAME = process.env.ADMIN_NAME || '系統管理員';
const ADMIN_PHONE = process.env.ADMIN_PHONE || '0900000000';

async function seedAdmin() {
  console.log('==============================================');
  console.log('智慧租屋管理系統 - 預設管理員 (ADMIN) 種子腳本');
  console.log('==============================================');

  // 1. 使用 bcryptjs 生成 10 rounds 密碼雜湊
  const saltRounds = 10;
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, saltRounds);

  console.log(`[1] 帳號: ${ADMIN_EMAIL}`);
  console.log(`[2] 明文密碼: ${ADMIN_PASSWORD}`);
  console.log(`[3] 生成雜湊 (10 rounds): ${passwordHash}`);

  // 2. 檢查資料庫連線字串
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.log('\n[提示] 尚未在 backend/.env 設定 DATABASE_URL。');
    console.log('您可以手動將以下 SQL 貼至 Supabase SQL Editor 執行：\n');
    console.log(`INSERT INTO Users (email, password_hash, full_name, phone, role, is_active)
VALUES (
  '${ADMIN_EMAIL}',
  '${passwordHash}',
  '${ADMIN_NAME}',
  '${ADMIN_PHONE}',
  'ADMIN',
  TRUE
)
ON CONFLICT (email) DO UPDATE 
SET password_hash = EXCLUDED.password_hash,
    role = 'ADMIN',
    is_active = TRUE;`);
    console.log('\n==============================================');
    return;
  }

  // 3. 若有連線字串，使用 pg 參數化查詢寫入
  const isSslEnabled = process.env.DB_SSL === 'true';
  const pool = new Pool({
    connectionString,
    ssl: isSslEnabled ? { rejectUnauthorized: false } : false,
  });

  try {
    const client = await pool.connect();
    console.log('\n[4] 正在連線至資料庫寫入管理員帳號...');

    const insertQuery = `
      INSERT INTO Users (email, password_hash, full_name, phone, role, is_active)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (email) DO UPDATE 
      SET password_hash = EXCLUDED.password_hash,
          role = 'ADMIN',
          is_active = TRUE
      RETURNING user_id, email, full_name, role, is_active, created_at;
    `;

    const values = [
      ADMIN_EMAIL,
      passwordHash,
      ADMIN_NAME,
      ADMIN_PHONE,
      'ADMIN',
      true,
    ];

    const result = await client.query(insertQuery, values);
    console.log('✔ 管理員帳號成功寫入 / 更新！');
    console.table(result.rows);
    client.release();
  } catch (err) {
    console.error('❌ 寫入資料庫失敗:', err.message);
  } finally {
    await pool.end();
  }
}

seedAdmin().catch(console.error);
