/**
 * db/reset_demo.js
 * 一鍵還原乾淨評測示範資料腳本：
 * 1. 強制檢查 --yes 參數防呆
 * 2. 依外鍵順序清空業務資料表（嚴禁 DROP TABLE），完整保留 admin@smartrental.com 管理員帳號與原密碼
 * 3. 遞迴清空 Supabase Storage (meter-photos) 內所有檔案與子目錄殘留
 * 4. 呼叫 db/seed_demo.js 重新灌入乾淨示範資料並印出各表總筆數確認
 *
 * 執行方式：
 *   node db/reset_demo.js --yes
 *   或在 backend/ 目錄執行：
 *   npm run seed:reset -- --yes
 */

const path = require('path');

// 確保能夠引用 backend 目錄下的 node_modules
const backendNodeModules = path.resolve(__dirname, '../backend/node_modules');
if (!module.paths.includes(backendNodeModules)) {
  module.paths.unshift(backendNodeModules);
}

const { Pool } = require('pg');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: path.resolve(__dirname, '../backend/.env') });
require('dotenv').config();

const { seedDemo } = require('./seed_demo');

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@smartrental.com').trim().toLowerCase();
const SUPABASE_BUCKET = process.env.SUPABASE_BUCKET || 'meter-photos';

function createDbPool() {
  const connectionString = process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : '';
  const hasDiscreteEnv = Boolean(process.env.DB_HOST || process.env.PGHOST);

  if (!connectionString && !hasDiscreteEnv) {
    return null;
  }

  const isSslEnabled =
    process.env.DB_SSL === 'true' ||
    (process.env.DB_SSL === undefined && connectionString.includes('sslmode=require'));
  const sslConfig = isSslEnabled ? { rejectUnauthorized: false } : false;

  if (connectionString) {
    return new Pool({ connectionString, ssl: sslConfig });
  }

  return new Pool({
    host: process.env.DB_HOST || process.env.PGHOST,
    port: Number(process.env.DB_PORT || process.env.PGPORT || 5432),
    user: process.env.DB_USER || process.env.PGUSER || 'postgres',
    password: process.env.DB_PASSWORD || process.env.PGPASSWORD || '',
    database: process.env.DB_NAME || process.env.PGDATABASE || 'postgres',
    ssl: sslConfig,
  });
}

function createSupabaseAdminClient() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return null;
  }
  return createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * 遞迴列出 Supabase Storage 指定 Bucket 底下所有檔案路徑（支援分頁與任意層級子目錄）
 */
async function collectAllStorageFilePaths(supabase, bucket, prefix = '') {
  const filePaths = [];
  const pageSize = 100;
  let offset = 0;

  while (true) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, {
      limit: pageSize,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });

    if (error) {
      throw new Error(`列出 Storage 目錄 (${prefix || '/'}) 失敗: ${error.message}`);
    }

    if (!Array.isArray(data) || data.length === 0) {
      break;
    }

    for (const entry of data) {
      if (!entry || !entry.name || entry.name === '.emptyFolderPlaceholder') {
        continue;
      }
      const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      const isFolder = entry.id === null && !entry.metadata;

      if (isFolder) {
        const nestedFiles = await collectAllStorageFilePaths(supabase, bucket, fullPath);
        filePaths.push(...nestedFiles);
      } else {
        filePaths.push(fullPath);
      }
    }

    if (data.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return filePaths;
}

async function clearStorageBucket(supabase, bucket) {
  if (!supabase) {
    console.warn(
      '⚠️ 未偵測到 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY，略過 Supabase Storage 清理。'
    );
    return 0;
  }

  const allPaths = await collectAllStorageFilePaths(supabase, bucket, '');
  if (allPaths.length === 0) {
    console.log(`✔ Supabase Storage (${bucket}) 目前為空，無須清理。`);
    return 0;
  }

  const chunkSize = 100;
  let removedCount = 0;

  for (let i = 0; i < allPaths.length; i += chunkSize) {
    const chunk = allPaths.slice(i, i + chunkSize);
    const { error } = await supabase.storage.from(bucket).remove(chunk);
    if (error) {
      throw new Error(`刪除 Storage 檔案失敗: ${error.message}`);
    }
    removedCount += chunk.length;
  }

  console.log(`✔ 已遞迴清除 Supabase Storage (${bucket}) 共 ${removedCount} 個檔案。`);
  return removedCount;
}

async function resetDemo() {
  const args = process.argv.slice(2);
  if (!args.includes('--yes')) {
    console.warn('==============================================================');
    console.warn('⚠️  危險操作防呆提醒：本腳本將清空所有業務資料與 Storage 照片！');
    console.warn('==============================================================');
    console.warn('執行後將會：');
    console.warn('  1. 清空 Monthly_Bills、Meter_Readings、Contracts、Room_Shared_Meters、Rooms、Shared_Meters');
    console.warn(`  2. 刪除 ${ADMIN_EMAIL} 以外之所有 Users 帳號（完整保留管理員帳號與原密碼）`);
    console.warn(`  3. 遞迴清空 Supabase Storage (${SUPABASE_BUCKET}) 內所有照片與子目錄`);
    console.warn('  4. 重新執行 db/seed_demo.js 灌入乾淨示範資料');
    console.warn('\n如確認執行，請加上 --yes 參數：');
    console.warn('  PowerShell (專案根目錄): node db/reset_demo.js --yes');
    console.warn('  PowerShell (backend 目錄): npm run seed:reset -- --yes');
    console.warn('==============================================================');
    process.exitCode = 1;
    return;
  }

  console.log('==============================================================');
  console.log('智慧租屋管理系統 - 一鍵還原乾淨示範資料 (db/reset_demo.js)');
  console.log('==============================================================');

  const pool = createDbPool();
  if (!pool) {
    console.error('❌ 尚未設定 DATABASE_URL（或 DB_HOST），請先確認 backend/.env 或環境變數。');
    process.exitCode = 1;
    return;
  }

  const supabase = createSupabaseAdminClient();
  const client = await pool.connect();
  let inTransaction = false;

  try {
    // 1. 依外鍵相依順序清空資料庫（嚴禁 DROP TABLE，完整保留 admin@smartrental.com）
    await client.query('BEGIN');
    inTransaction = true;

    const delBills = await client.query('DELETE FROM Monthly_Bills;');
    const delReadings = await client.query('DELETE FROM Meter_Readings;');
    const delContracts = await client.query('DELETE FROM Contracts;');
    const delRoomShared = await client.query('DELETE FROM Room_Shared_Meters;');
    const delRooms = await client.query('DELETE FROM Rooms;');
    const delSharedMeters = await client.query('DELETE FROM Shared_Meters;');
    const delUsers = await client.query('DELETE FROM Users WHERE LOWER(email) <> $1;', [
      ADMIN_EMAIL,
    ]);

    const adminCheck = await client.query(
      'SELECT email, role, is_active FROM Users WHERE LOWER(email) = $1 LIMIT 1;',
      [ADMIN_EMAIL]
    );

    await client.query('COMMIT');
    inTransaction = false;

    console.log('✔ 資料庫業務資料已依外鍵順序清空（未執行任何 DROP TABLE）：');
    console.log(
      `  刪除筆數：Bills=${delBills.rowCount}, Readings=${delReadings.rowCount}, Contracts=${delContracts.rowCount}, Room_Shared_Meters=${delRoomShared.rowCount}, Rooms=${delRooms.rowCount}, Shared_Meters=${delSharedMeters.rowCount}, 非管理員 Users=${delUsers.rowCount}`
    );

    if (adminCheck.rows.length === 1) {
      console.log(`✔ 系統管理員帳號已完整保留：${adminCheck.rows[0].email} (${adminCheck.rows[0].role})`);
    } else {
      console.warn(`⚠️ 資料庫中未找到 ${ADMIN_EMAIL}，請確認是否已執行 npm run seed:admin。`);
    }

    // 2. 遞迴清空 Supabase Storage (meter-photos)
    await clearStorageBucket(supabase, SUPABASE_BUCKET);

    // 3. 重新呼叫既有 db/seed_demo.js 灌入乾淨示範資料
    console.log('\n▶ 正在呼叫 db/seed_demo.js 重新灌入示範資料...\n');
    await seedDemo();

    if (process.exitCode && process.exitCode !== 0) {
      throw new Error('db/seed_demo.js 執行失敗，請檢查上方錯誤訊息');
    }

    // 4. 查詢並印出最終各資料表筆數確認
    const summaryRes = await client.query(`
      SELECT
        (SELECT COUNT(*)::INT FROM Users) AS users,
        (SELECT COUNT(*)::INT FROM Shared_Meters) AS shared_meters,
        (SELECT COUNT(*)::INT FROM Rooms) AS rooms,
        (SELECT COUNT(*)::INT FROM Room_Shared_Meters) AS room_shared_meters,
        (SELECT COUNT(*)::INT FROM Contracts) AS contracts,
        (SELECT COUNT(*)::INT FROM Meter_Readings) AS meter_readings,
        (SELECT COUNT(*)::INT FROM Monthly_Bills) AS monthly_bills;
    `);

    console.log('==============================================================');
    console.log('✔ 一鍵還原完成！目前資料庫各表總筆數確認（預期 Users=4, Rooms=3, Contracts=2, Bills=5）：');
    console.table(summaryRes.rows);
    console.log('==============================================================');
  } catch (err) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
    console.error('❌ 還原示範資料失敗:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  resetDemo().catch((err) => {
    console.error('❌ 執行過程發生未預期錯誤:', err);
    process.exitCode = 1;
  });
}

module.exports = { resetDemo };
