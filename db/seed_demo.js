/**
 * db/seed_demo.js
 * 老師評分 / 展示專用示範資料種子腳本（具冪等性防呆，重複執行不報錯且不動到 admin@smartrental.com）。
 *
 * 灌入資料內容：
 * - 1 位示範房東、2 位示範房客（均使用 bcryptjs 10 rounds 雜湊）
 * - 1 個公用電表
 * - 3 間房（201、202 出租中；203 空房），並綁定公電分攤比例 (0.35 / 0.35 / 0.30)
 * - 2 份有效租賃合約 (ACTIVE)
 * - 期初與近三月／當月獨立電表抄表紀錄
 * - 涵蓋 PAID、VERIFYING、UNPAID、OVERDUE 四種狀態之月結帳單（含一筆被退回之逾期帳單）
 *
 * 執行方式：
 *   node db/seed_demo.js
 *   或在 backend/ 目錄執行 npm run seed:demo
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
require('dotenv').config();

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo123!';

const DEMO_USERS = {
  landlord: {
    email: 'landlord.demo@smartrental.com',
    password: DEMO_PASSWORD,
    full_name: '陳志明（示範房東）',
    phone: '0911000101',
    role: 'LANDLORD',
  },
  tenant1: {
    email: 'tenant1.demo@smartrental.com',
    password: DEMO_PASSWORD,
    full_name: '林小美（示範房客）',
    phone: '0922000201',
    role: 'TENANT',
  },
  tenant2: {
    email: 'tenant2.demo@smartrental.com',
    password: DEMO_PASSWORD,
    full_name: '王大明（示範房客）',
    phone: '0922000202',
    role: 'TENANT',
  },
};

function pad2(num) {
  return String(num).padStart(2, '0');
}

/**
 * 取得台灣時區 (Asia/Taipei, UTC+8) 的基準日期與月份序列，
 * 確保 UNPAID 帳單截止日在未來、OVERDUE 帳單截止日在過去。
 */
function buildTaipeiDateContext() {
  const taipeiMs = Date.now() + 8 * 60 * 60 * 1000;
  const nowTaipei = new Date(taipeiMs);
  const year = nowTaipei.getUTCFullYear();
  const month = nowTaipei.getUTCMonth(); // 0-indexed
  const day = nowTaipei.getUTCDate();

  function formatYmd(dateObj) {
    return `${dateObj.getUTCFullYear()}-${pad2(dateObj.getUTCMonth() + 1)}-${pad2(
      dateObj.getUTCDate()
    )}`;
  }

  function shiftMonth(offset) {
    const d = new Date(Date.UTC(year, month + offset, 1));
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
  }

  function addDays(days) {
    const d = new Date(Date.UTC(year, month, day + days));
    return formatYmd(d);
  }

  const startDateObj = new Date(Date.UTC(year, month - 3, 1));
  const endDateObj = new Date(Date.UTC(year + 1, month - 3, 0));

  return {
    monthMinus3: shiftMonth(-3),
    monthMinus2: shiftMonth(-2),
    monthMinus1: shiftMonth(-1),
    currentMonth: shiftMonth(0),
    contractStartDate: formatYmd(startDateObj),
    contractEndDate: formatYmd(endDateObj),
    paidDueDate: addDays(-40),
    overdueDueDate: addDays(-10),
    verifyingDueDate: addDays(5),
    unpaidDueDate: addDays(15),
    initialRecordedAt: `${formatYmd(startDateObj)}T09:00:00+08:00`,
    monthMinus2RecordedAt: `${shiftMonth(-2)}-28T18:00:00+08:00`,
    monthMinus1RecordedAt: `${shiftMonth(-1)}-28T18:00:00+08:00`,
    currentRecordedAt: `${addDays(-1)}T18:00:00+08:00`,
    paidAtPast: `${addDays(-42)}T14:30:00+08:00`,
    verifiedAtPast: `${addDays(-41)}T10:15:00+08:00`,
    verifyingPaidAt: `${addDays(-1)}T20:45:00+08:00`,
  };
}

function calcIndElecAmount(currentVal, prevVal, rate) {
  const diffX10 = Math.round(currentVal * 10) - Math.round(prevVal * 10);
  const rateX100 = Math.round(rate * 100);
  return Math.floor((diffX10 * rateX100 + 500) / 1000);
}

function calcSharedElecAmount(totalKwh, rate, splitRatio) {
  return Math.round(Number((totalKwh * rate * splitRatio).toFixed(8)));
}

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

async function ensureUser(client, userSpec, passwordHash) {
  const existing = await client.query(
    'SELECT user_id, email, role FROM Users WHERE email = $1 LIMIT 1;',
    [userSpec.email]
  );
  if (existing.rows.length > 0) {
    return { userId: existing.rows[0].user_id, created: false };
  }

  const inserted = await client.query(
    `
      INSERT INTO Users (email, password_hash, full_name, phone, role, is_active)
      VALUES ($1, $2, $3, $4, $5, TRUE)
      RETURNING user_id;
    `,
    [userSpec.email, passwordHash, userSpec.full_name, userSpec.phone, userSpec.role]
  );
  return { userId: inserted.rows[0].user_id, created: true };
}

async function ensureSharedMeter(client, landlordId, meterName, description) {
  const existing = await client.query(
    `
      SELECT shared_meter_id
      FROM Shared_Meters
      WHERE landlord_id = $1 AND meter_name = $2
      LIMIT 1;
    `,
    [landlordId, meterName]
  );
  if (existing.rows.length > 0) {
    return { sharedMeterId: existing.rows[0].shared_meter_id, created: false };
  }

  const inserted = await client.query(
    `
      INSERT INTO Shared_Meters (landlord_id, meter_name, description)
      VALUES ($1, $2, $3)
      RETURNING shared_meter_id;
    `,
    [landlordId, meterName, description]
  );
  return { sharedMeterId: inserted.rows[0].shared_meter_id, created: true };
}

async function ensureRoom(client, landlordId, roomSpec) {
  const existing = await client.query(
    `
      SELECT room_id
      FROM Rooms
      WHERE landlord_id = $1 AND property_name = $2 AND room_number = $3
      LIMIT 1;
    `,
    [landlordId, roomSpec.property_name, roomSpec.room_number]
  );
  if (existing.rows.length > 0) {
    return { roomId: existing.rows[0].room_id, created: false };
  }

  const inserted = await client.query(
    `
      INSERT INTO Rooms (
        landlord_id,
        property_name,
        room_number,
        base_rent,
        electricity_rate,
        water_fee,
        status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING room_id;
    `,
    [
      landlordId,
      roomSpec.property_name,
      roomSpec.room_number,
      roomSpec.base_rent,
      roomSpec.electricity_rate,
      roomSpec.water_fee,
      roomSpec.status,
    ]
  );
  return { roomId: inserted.rows[0].room_id, created: true };
}

async function ensureRoomSharedMeter(client, roomId, sharedMeterId, splitRatio) {
  await client.query(
    `
      INSERT INTO Room_Shared_Meters (room_id, shared_meter_id, split_ratio)
      VALUES ($1, $2, $3)
      ON CONFLICT (room_id, shared_meter_id) DO UPDATE
      SET split_ratio = EXCLUDED.split_ratio;
    `,
    [roomId, sharedMeterId, splitRatio]
  );
}

async function ensureActiveContract(client, spec) {
  const existing = await client.query(
    `
      SELECT contract_id
      FROM Contracts
      WHERE room_id = $1 AND status = 'ACTIVE'
      LIMIT 1;
    `,
    [spec.roomId]
  );
  if (existing.rows.length > 0) {
    return { contractId: existing.rows[0].contract_id, created: false };
  }

  const inserted = await client.query(
    `
      INSERT INTO Contracts (room_id, tenant_id, start_date, end_date, deposit_amount, status)
      VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
      RETURNING contract_id;
    `,
    [spec.roomId, spec.tenantId, spec.startDate, spec.endDate, spec.depositAmount]
  );

  await client.query("UPDATE Rooms SET status = 'OCCUPIED' WHERE room_id = $1;", [spec.roomId]);

  return { contractId: inserted.rows[0].contract_id, created: true };
}

async function ensureMeterReading(client, spec) {
  const existing = spec.isInitial
    ? await client.query(
        `
          SELECT reading_id
          FROM Meter_Readings
          WHERE room_id = $1 AND is_initial = TRUE
          ORDER BY recorded_at ASC
          LIMIT 1;
        `,
        [spec.roomId]
      )
    : await client.query(
        `
          SELECT reading_id
          FROM Meter_Readings
          WHERE room_id = $1 AND billing_month = $2 AND is_initial = FALSE
          LIMIT 1;
        `,
        [spec.roomId, spec.billingMonth]
      );

  if (existing.rows.length > 0) {
    return { readingId: existing.rows[0].reading_id, created: false };
  }

  const inserted = await client.query(
    `
      INSERT INTO Meter_Readings (
        room_id,
        recorded_by,
        billing_month,
        reading_value,
        photo_url,
        is_initial,
        recorded_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING reading_id;
    `,
    [
      spec.roomId,
      spec.recordedBy,
      spec.billingMonth,
      spec.readingValue,
      spec.photoUrl || null,
      Boolean(spec.isInitial),
      spec.recordedAt,
    ]
  );
  return { readingId: inserted.rows[0].reading_id, created: true };
}

async function ensureMonthlyBill(client, spec) {
  const existing = await client.query(
    `
      SELECT bill_id
      FROM Monthly_Bills
      WHERE (contract_id = $1 AND billing_month = $2)
         OR reading_id = $3
      LIMIT 1;
    `,
    [spec.contractId, spec.billingMonth, spec.readingId]
  );

  if (existing.rows.length > 0) {
    return { billId: existing.rows[0].bill_id, created: false };
  }

  const inserted = await client.query(
    `
      INSERT INTO Monthly_Bills (
        contract_id,
        reading_id,
        billing_month,
        rent_amount,
        water_amount,
        ind_elec_amount,
        shared_elec_amount,
        total_amount,
        status,
        due_date,
        account_last_five,
        reject_reason,
        paid_at,
        verified_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING bill_id;
    `,
    [
      spec.contractId,
      spec.readingId,
      spec.billingMonth,
      spec.rentAmount,
      spec.waterAmount,
      spec.indElecAmount,
      spec.sharedElecAmount,
      spec.totalAmount,
      spec.status,
      spec.dueDate,
      spec.accountLastFive || null,
      spec.rejectReason || null,
      spec.paidAt || null,
      spec.verifiedAt || null,
    ]
  );

  return { billId: inserted.rows[0].bill_id, created: true };
}

function printLoginGuide(dates) {
  console.log('\n==============================================================');
  console.log('智慧租屋管理系統 - 評測展示帳號清單');
  console.log('==============================================================');
  console.table([
    {
      角色: 'ADMIN (平台管理員)',
      電子信箱: process.env.ADMIN_EMAIL || 'admin@smartrental.com',
      密碼: '(沿用既有設定，預設 Admin123!)',
      展示重點: '系統統計與全站帳號啟用/停用控管（本腳本不異動）',
    },
    {
      角色: 'LANDLORD (示範房東)',
      電子信箱: DEMO_USERS.landlord.email,
      密碼: DEMO_USERS.landlord.password,
      展示重點: '陽光學苑 201/202/203、公電分攤、4 種狀態帳單與對帳核銷',
    },
    {
      角色: 'TENANT (示範房客 A)',
      電子信箱: DEMO_USERS.tenant1.email,
      密碼: DEMO_USERS.tenant1.password,
      展示重點: `201 房：含 PAID (${dates.monthMinus2})、VERIFYING (${dates.monthMinus1})、UNPAID (${dates.currentMonth})`,
    },
    {
      角色: 'TENANT (示範房客 B)',
      電子信箱: DEMO_USERS.tenant2.email,
      密碼: DEMO_USERS.tenant2.password,
      展示重點: `202 房：含 PAID (${dates.monthMinus2}) 與 OVERDUE 含退回原因 (${dates.monthMinus1})，可測重新回報與當月抄表`,
    },
  ]);
  console.log('==============================================================\n');
}

async function seedDemo() {
  console.log('==============================================================');
  console.log('智慧租屋管理系統 - 評測展示資料種子腳本 (db/seed_demo.js)');
  console.log('==============================================================');

  const pool = createDbPool();
  if (!pool) {
    console.error('❌ 尚未設定 DATABASE_URL（或 DB_HOST），請先確認 backend/.env 或環境變數。');
    process.exitCode = 1;
    return;
  }

  const dates = buildTaipeiDateContext();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const client = await pool.connect();
  let inTransaction = false;

  try {
    await client.query('BEGIN');
    inTransaction = true;

    // 1. 建立 1 位示範房東 + 2 位示範房客（絕不動到既有 admin@smartrental.com）
    const landlordRes = await ensureUser(client, DEMO_USERS.landlord, passwordHash);
    const tenant1Res = await ensureUser(client, DEMO_USERS.tenant1, passwordHash);
    const tenant2Res = await ensureUser(client, DEMO_USERS.tenant2, passwordHash);

    const landlordId = landlordRes.userId;
    const tenant1Id = tenant1Res.userId;
    const tenant2Id = tenant2Res.userId;

    // 2. 建立 1 個公用電表
    const sharedMeterRes = await ensureSharedMeter(
      client,
      landlordId,
      '陽光學苑 1F-3F 公共梯間與飲水機電表',
      '公共走道照明、投幣式洗衣機區與冰溫熱飲水機共用電表'
    );
    const sharedMeterId = sharedMeterRes.sharedMeterId;

    // 3. 建立 3 間房（201、202 出租中；203 空房）並綁定公電分攤權重 (總和 1.0000)
    const room201Spec = {
      property_name: '陽光學苑',
      room_number: '201',
      base_rent: 12000,
      electricity_rate: 5.5,
      water_fee: 150,
      status: 'OCCUPIED',
      split_ratio: 0.35,
    };
    const room202Spec = {
      property_name: '陽光學苑',
      room_number: '202',
      base_rent: 10500,
      electricity_rate: 5.5,
      water_fee: 150,
      status: 'OCCUPIED',
      split_ratio: 0.35,
    };
    const room203Spec = {
      property_name: '陽光學苑',
      room_number: '203',
      base_rent: 11000,
      electricity_rate: 5.5,
      water_fee: 150,
      status: 'VACANT',
      split_ratio: 0.3,
    };

    const room201Res = await ensureRoom(client, landlordId, room201Spec);
    const room202Res = await ensureRoom(client, landlordId, room202Spec);
    const room203Res = await ensureRoom(client, landlordId, room203Spec);

    await ensureRoomSharedMeter(client, room201Res.roomId, sharedMeterId, room201Spec.split_ratio);
    await ensureRoomSharedMeter(client, room202Res.roomId, sharedMeterId, room202Spec.split_ratio);
    await ensureRoomSharedMeter(client, room203Res.roomId, sharedMeterId, room203Spec.split_ratio);

    // 4. 建立 2 份有效合約 (201 綁房客 A、202 綁房客 B；203 維持空房)
    const contract201Res = await ensureActiveContract(client, {
      roomId: room201Res.roomId,
      tenantId: tenant1Id,
      startDate: dates.contractStartDate,
      endDate: dates.contractEndDate,
      depositAmount: 24000,
    });
    const contract202Res = await ensureActiveContract(client, {
      roomId: room202Res.roomId,
      tenantId: tenant2Id,
      startDate: dates.contractStartDate,
      endDate: dates.contractEndDate,
      depositAmount: 21000,
    });

    // 5. 建立期初與月度獨立電表抄表紀錄
    // 201 房：期初 -> 前二月 -> 上月 -> 當月
    await ensureMeterReading(client, {
      roomId: room201Res.roomId,
      recordedBy: landlordId,
      billingMonth: dates.monthMinus3,
      readingValue: 1000.0,
      isInitial: true,
      recordedAt: dates.initialRecordedAt,
    });
    const r201M2 = await ensureMeterReading(client, {
      roomId: room201Res.roomId,
      recordedBy: tenant1Id,
      billingMonth: dates.monthMinus2,
      readingValue: 1120.5,
      isInitial: false,
      recordedAt: dates.monthMinus2RecordedAt,
    });
    const r201M1 = await ensureMeterReading(client, {
      roomId: room201Res.roomId,
      recordedBy: tenant1Id,
      billingMonth: dates.monthMinus1,
      readingValue: 1255.0,
      isInitial: false,
      recordedAt: dates.monthMinus1RecordedAt,
    });
    const r201Curr = await ensureMeterReading(client, {
      roomId: room201Res.roomId,
      recordedBy: tenant1Id,
      billingMonth: dates.currentMonth,
      readingValue: 1380.5,
      isInitial: false,
      recordedAt: dates.currentRecordedAt,
    });

    // 202 房：期初 -> 前二月 -> 上月（當月留白供展示即時抄表上傳）
    await ensureMeterReading(client, {
      roomId: room202Res.roomId,
      recordedBy: landlordId,
      billingMonth: dates.monthMinus3,
      readingValue: 2000.0,
      isInitial: true,
      recordedAt: dates.initialRecordedAt,
    });
    const r202M2 = await ensureMeterReading(client, {
      roomId: room202Res.roomId,
      recordedBy: tenant2Id,
      billingMonth: dates.monthMinus2,
      readingValue: 2095.0,
      isInitial: false,
      recordedAt: dates.monthMinus2RecordedAt,
    });
    const r202M1 = await ensureMeterReading(client, {
      roomId: room202Res.roomId,
      recordedBy: tenant2Id,
      billingMonth: dates.monthMinus1,
      readingValue: 2210.0,
      isInitial: false,
      recordedAt: dates.monthMinus1RecordedAt,
    });

    // 6. 建立涵蓋 PAID / VERIFYING / UNPAID / OVERDUE 四種狀態之月結帳單
    // (a) 201 房前二月 -> PAID
    const b201M2Ind = calcIndElecAmount(1120.5, 1000.0, room201Spec.electricity_rate);
    const b201M2Shared = calcSharedElecAmount(180, room201Spec.electricity_rate, room201Spec.split_ratio);
    const bill201Paid = await ensureMonthlyBill(client, {
      contractId: contract201Res.contractId,
      readingId: r201M2.readingId,
      billingMonth: dates.monthMinus2,
      rentAmount: room201Spec.base_rent,
      waterAmount: room201Spec.water_fee,
      indElecAmount: b201M2Ind,
      sharedElecAmount: b201M2Shared,
      totalAmount: room201Spec.base_rent + room201Spec.water_fee + b201M2Ind + b201M2Shared,
      status: 'PAID',
      dueDate: dates.paidDueDate,
      accountLastFive: '12345',
      paidAt: dates.paidAtPast,
      verifiedAt: dates.verifiedAtPast,
    });

    // (b) 201 房上月 -> VERIFYING（已回報後五碼，待房東於後台一鍵核銷或退回）
    const b201M1Ind = calcIndElecAmount(1255.0, 1120.5, room201Spec.electricity_rate);
    const b201M1Shared = calcSharedElecAmount(200, room201Spec.electricity_rate, room201Spec.split_ratio);
    const bill201Verifying = await ensureMonthlyBill(client, {
      contractId: contract201Res.contractId,
      readingId: r201M1.readingId,
      billingMonth: dates.monthMinus1,
      rentAmount: room201Spec.base_rent,
      waterAmount: room201Spec.water_fee,
      indElecAmount: b201M1Ind,
      sharedElecAmount: b201M1Shared,
      totalAmount: room201Spec.base_rent + room201Spec.water_fee + b201M1Ind + b201M1Shared,
      status: 'VERIFYING',
      dueDate: dates.verifyingDueDate,
      accountLastFive: '54321',
      paidAt: dates.verifyingPaidAt,
    });

    // (c) 201 房當月 -> UNPAID（待繳費，截止日在未來）
    const b201CurrInd = calcIndElecAmount(1380.5, 1255.0, room201Spec.electricity_rate);
    const b201CurrShared = calcSharedElecAmount(190, room201Spec.electricity_rate, room201Spec.split_ratio);
    const bill201Unpaid = await ensureMonthlyBill(client, {
      contractId: contract201Res.contractId,
      readingId: r201Curr.readingId,
      billingMonth: dates.currentMonth,
      rentAmount: room201Spec.base_rent,
      waterAmount: room201Spec.water_fee,
      indElecAmount: b201CurrInd,
      sharedElecAmount: b201CurrShared,
      totalAmount: room201Spec.base_rent + room201Spec.water_fee + b201CurrInd + b201CurrShared,
      status: 'UNPAID',
      dueDate: dates.unpaidDueDate,
    });

    // (d) 202 房前二月 -> PAID
    const b202M2Ind = calcIndElecAmount(2095.0, 2000.0, room202Spec.electricity_rate);
    const b202M2Shared = calcSharedElecAmount(180, room202Spec.electricity_rate, room202Spec.split_ratio);
    const bill202Paid = await ensureMonthlyBill(client, {
      contractId: contract202Res.contractId,
      readingId: r202M2.readingId,
      billingMonth: dates.monthMinus2,
      rentAmount: room202Spec.base_rent,
      waterAmount: room202Spec.water_fee,
      indElecAmount: b202M2Ind,
      sharedElecAmount: b202M2Shared,
      totalAmount: room202Spec.base_rent + room202Spec.water_fee + b202M2Ind + b202M2Shared,
      status: 'PAID',
      dueDate: dates.paidDueDate,
      accountLastFive: '67890',
      paidAt: dates.paidAtPast,
      verifiedAt: dates.verifiedAtPast,
    });

    // (e) 202 房上月 -> OVERDUE（已逾期且帶退回原因，供展示警示與重新回報後五碼）
    const b202M1Ind = calcIndElecAmount(2210.0, 2095.0, room202Spec.electricity_rate);
    const b202M1Shared = calcSharedElecAmount(200, room202Spec.electricity_rate, room202Spec.split_ratio);
    const bill202Overdue = await ensureMonthlyBill(client, {
      contractId: contract202Res.contractId,
      readingId: r202M1.readingId,
      billingMonth: dates.monthMinus1,
      rentAmount: room202Spec.base_rent,
      waterAmount: room202Spec.water_fee,
      indElecAmount: b202M1Ind,
      sharedElecAmount: b202M1Shared,
      totalAmount: room202Spec.base_rent + room202Spec.water_fee + b202M1Ind + b202M1Shared,
      status: 'OVERDUE',
      dueDate: dates.overdueDueDate,
      rejectReason: '核對銀行入帳明細查無末五碼 99887 轉帳紀錄，請確認金額與帳號後重新回報。',
    });

    await client.query('COMMIT');
    inTransaction = false;

    const createdBills = [
      bill201Paid,
      bill201Verifying,
      bill201Unpaid,
      bill202Paid,
      bill202Overdue,
    ].filter((b) => b.created).length;

    console.log('✔ 示範展示資料寫入 / 檢查完成（具冪等性，未異動 admin@smartrental.com）！');
    console.log(
      `  本次新增：房東 ${landlordRes.created ? 1 : 0} 位、房客 ${
        (tenant1Res.created ? 1 : 0) + (tenant2Res.created ? 1 : 0)
      } 位、公電表 ${sharedMeterRes.created ? 1 : 0} 個、房間 ${
        (room201Res.created ? 1 : 0) + (room202Res.created ? 1 : 0) + (room203Res.created ? 1 : 0)
      } 間、合約 ${(contract201Res.created ? 1 : 0) + (contract202Res.created ? 1 : 0)} 份、帳單 ${createdBills} 筆。`
    );

    printLoginGuide(dates);
  } catch (err) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
    console.error('❌ 寫入示範資料失敗:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  seedDemo().catch((err) => {
    console.error('❌ 執行過程發生未預期錯誤:', err);
    process.exitCode = 1;
  });
}

module.exports = { seedDemo };
