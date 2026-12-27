/**
 * 自動化驗收測試腳本 (TC-01 ~ TC-06 + 完整業務流程驗證)
 * 執行方式：cd backend && npm test
 *
 * 測試完成後會自動清除本次建立之所有測試資料與 Supabase Storage 測試圖片，
 * 保留預設管理員帳號 (admin@smartrental.com) 與既有正式資料。
 */

const assert = require('assert');
const http = require('http');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const db = require('../src/config/db');
const { supabase, supabaseBucket } = require('../src/config/supabase');

// 1x1 像素透明 PNG 測試圖片 (合法 PNG binary)
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

const RUN_ID = Date.now().toString().slice(-6);
const TEST_USERS = {
  landlord: {
    email: `test_landlord_${RUN_ID}@example.com`,
    password: 'Password123',
    full_name: '測試房東',
    phone: `0981${RUN_ID}`,
    role: 'LANDLORD',
  },
  tenantA: {
    email: `test_tenant_a_${RUN_ID}@example.com`,
    password: 'Password123',
    full_name: '測試房客A',
    phone: `0982${RUN_ID}`,
    role: 'TENANT',
  },
  tenantB: {
    email: `test_tenant_b_${RUN_ID}@example.com`,
    password: 'Password123',
    full_name: '測試房客B',
    phone: `0983${RUN_ID}`,
    role: 'TENANT',
  },
  tenantC: {
    email: `test_tenant_c_${RUN_ID}@example.com`,
    password: 'Password123',
    full_name: '測試房客C',
    phone: `0984${RUN_ID}`,
    role: 'TENANT',
  },
};

function getTaipeiTestDates() {
  const taipeiNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const y = taipeiNow.getUTCFullYear();
  const m = taipeiNow.getUTCMonth();
  const d = taipeiNow.getUTCDate();
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtDate = (dt) =>
    `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;

  const currentMonth = `${y}-${pad2(m + 1)}`;
  const startDt = new Date(Date.UTC(y, m - 1, 1));
  const endDt = new Date(Date.UTC(y + 1, m - 1, 0));
  const futureDueDt = new Date(Date.UTC(y, m, d + 15));

  return {
    currentMonth,
    contractStartDate: fmtDate(startDt),
    contractEndDate: fmtDate(endDt),
    futureDueDate: fmtDate(futureDueDt),
  };
}

const TEST_DATES = getTaipeiTestDates();

const uploadedStoragePaths = [];
let server = null;
let baseUrl = '';

const results = [];

function recordPass(name) {
  results.push({ name, passed: true });
  console.log(`✅ PASS: ${name}`);
}

async function apiJson(method, endpoint, { token, body } = {}) {
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
}

async function apiMultipart(endpoint, { token, fields = {}, file } = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, String(v));
  }
  if (file) {
    const blob = new Blob([file.buffer], { type: file.mimeType });
    form.append(file.fieldName || 'meter_photo', blob, file.filename);
  }

  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers,
    body: form,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
}

function extractStoragePathFromPublicUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const marker = `/storage/v1/object/public/${supabaseBucket}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(url.slice(idx + marker.length));
}

async function cleanupTestData() {
  console.log('\n🧹 正在清理本次測試產生之假資料與圖片...');
  const emails = Object.values(TEST_USERS).map((u) => u.email);

  // 1. 清除 Supabase Storage 上傳的測試圖片
  if (supabase && uploadedStoragePaths.length > 0) {
    const { error } = await supabase.storage
      .from(supabaseBucket)
      .remove(uploadedStoragePaths);
    if (error) {
      console.warn('⚠️ 清理 Storage 圖片時發生警告:', error.message);
    } else {
      console.log(`   已刪除 ${uploadedStoragePaths.length} 張測試電表圖片`);
    }
  }

  // 2. 依外鍵相依順序清除資料表測試紀錄
  const userRes = await db.query(
    `SELECT user_id FROM Users WHERE email = ANY($1::text[]);`,
    [emails]
  );
  const userIds = userRes.rows.map((r) => r.user_id);

  if (userIds.length > 0) {
    const roomRes = await db.query(
      `SELECT room_id FROM Rooms WHERE landlord_id = ANY($1::uuid[]);`,
      [userIds]
    );
    const roomIds = roomRes.rows.map((r) => r.room_id);

    if (roomIds.length > 0) {
      await db.query(
        `DELETE FROM Monthly_Bills
         WHERE contract_id IN (SELECT contract_id FROM Contracts WHERE room_id = ANY($1::uuid[]));`,
        [roomIds]
      );
      await db.query(
        `DELETE FROM Meter_Readings WHERE room_id = ANY($1::uuid[]);`,
        [roomIds]
      );
      await db.query(
        `DELETE FROM Contracts WHERE room_id = ANY($1::uuid[]);`,
        [roomIds]
      );
      await db.query(
        `DELETE FROM Room_Shared_Meters WHERE room_id = ANY($1::uuid[]);`,
        [roomIds]
      );
      await db.query(
        `DELETE FROM Rooms WHERE room_id = ANY($1::uuid[]);`,
        [roomIds]
      );
    }

    await db.query(
      `DELETE FROM Shared_Meters WHERE landlord_id = ANY($1::uuid[]);`,
      [userIds]
    );
    await db.query(
      `DELETE FROM Users WHERE user_id = ANY($1::uuid[]);`,
      [userIds]
    );
  }

  // 確認清理乾淨且保留預設管理員
  const remainTestUsers = await db.query(
    `SELECT COUNT(*)::INT AS cnt FROM Users WHERE email = ANY($1::text[]);`,
    [emails]
  );
  assert.strictEqual(remainTestUsers.rows[0].cnt, 0, '測試使用者未完全清除');

  const adminCheck = await db.query(
    `SELECT email, role, is_active FROM Users WHERE email = $1;`,
    ['admin@smartrental.com']
  );
  assert.strictEqual(adminCheck.rows.length, 1, '預設管理員帳號應完整保留');
  assert.strictEqual(adminCheck.rows[0].role, 'ADMIN');
  console.log('✔ 測試資料已完全清除，預設管理員帳號 (admin@smartrental.com) 完整保留。');
}

async function runTests() {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`🚀 測試伺服器啟動於 ${baseUrl}\n`);

  // ------------------------------------------------------------------
  // 0. Health Check
  // ------------------------------------------------------------------
  {
    const res = await apiJson('GET', '/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.status, 'ok');
    recordPass('Health Check (GET /api/v1/health)');
  }

  // ------------------------------------------------------------------
  // 1. FR-01 註冊驗證、衝突防呆與 2 小時 JWT 效期
  // ------------------------------------------------------------------
  let landlordToken, tenantAToken, tenantBToken, adminToken;
  let landlordUser, tenantAUser, tenantBUser;

  {
    // 禁止註冊 ADMIN
    const badRole = await apiJson('POST', '/auth/register', {
      body: { ...TEST_USERS.landlord, role: 'ADMIN' },
    });
    assert.strictEqual(badRole.status, 400);

    // 密碼不符合規則
    const badPwd = await apiJson('POST', '/auth/register', {
      body: { ...TEST_USERS.landlord, password: 'weak' },
    });
    assert.strictEqual(badPwd.status, 400);

    // 手機格式錯誤
    const badPhone = await apiJson('POST', '/auth/register', {
      body: { ...TEST_USERS.landlord, phone: '0812345678' },
    });
    assert.strictEqual(badPhone.status, 400);

    // 正常註冊房東與兩位房客
    const regL = await apiJson('POST', '/auth/register', { body: TEST_USERS.landlord });
    assert.strictEqual(regL.status, 201);
    landlordToken = regL.body.data.token;
    landlordUser = regL.body.data.user;

    // 驗證 JWT 效期嚴格為 7200 秒 (2h)
    const decoded = jwt.decode(landlordToken);
    assert.strictEqual(decoded.exp - decoded.iat, 7200, 'JWT 效期必須為 7200 秒 (2h)');

    // 重複 Email 回 409
    const dupEmail = await apiJson('POST', '/auth/register', { body: TEST_USERS.landlord });
    assert.strictEqual(dupEmail.status, 409);

    const regA = await apiJson('POST', '/auth/register', { body: TEST_USERS.tenantA });
    assert.strictEqual(regA.status, 201);
    tenantAToken = regA.body.data.token;
    tenantAUser = regA.body.data.user;

    const regB = await apiJson('POST', '/auth/register', { body: TEST_USERS.tenantB });
    assert.strictEqual(regB.status, 201);
    tenantBToken = regB.body.data.token;
    tenantBUser = regB.body.data.user;

    const regC = await apiJson('POST', '/auth/register', { body: TEST_USERS.tenantC });
    assert.strictEqual(regC.status, 201);

    recordPass('FR-01 使用者註冊、格式檢驗、409 衝突與 JWT 2h 效期');
  }

  // ------------------------------------------------------------------
  // 2. FR-02 登入 + FR-09 管理員管理 + TC-06 停用帳號登入阻擋
  // ------------------------------------------------------------------
  {
    // 密碼錯誤 -> 401
    const wrongPwd = await apiJson('POST', '/auth/login', {
      body: { email: TEST_USERS.landlord.email, password: 'WrongPassword9' },
    });
    assert.strictEqual(wrongPwd.status, 401);

    // 管理員登入
    const adminLogin = await apiJson('POST', '/auth/login', {
      body: {
        email: process.env.ADMIN_EMAIL || 'admin@smartrental.com',
        password: process.env.ADMIN_PASSWORD || 'Admin123!',
      },
    });
    assert.strictEqual(adminLogin.status, 200);
    adminToken = adminLogin.body.data.token;

    // 非管理員呼叫 Admin API -> 403
    const forbiddenAdmin = await apiJson('GET', '/admin/users', { token: landlordToken });
    assert.strictEqual(forbiddenAdmin.status, 403);

    // 管理員停用 Tenant B
    const disableRes = await apiJson('PATCH', `/admin/users/${tenantBUser.user_id}/status`, {
      token: adminToken,
      body: { is_active: false },
    });
    assert.strictEqual(disableRes.status, 200);
    assert.strictEqual(disableRes.body.data.is_active, false);

    // TC-06: 停用帳號以正確帳密登入 -> 403 且無 Token
    const blockedLogin = await apiJson('POST', '/auth/login', {
      body: { email: TEST_USERS.tenantB.email, password: TEST_USERS.tenantB.password },
    });
    assert.strictEqual(blockedLogin.status, 403);
    assert.strictEqual(blockedLogin.body.data, undefined);

    // 重新啟用 Tenant B 並驗證恢復登入
    const enableRes = await apiJson('PATCH', `/admin/users/${tenantBUser.user_id}/status`, {
      token: adminToken,
      body: { is_active: true },
    });
    assert.strictEqual(enableRes.status, 200);

    const loginB = await apiJson('POST', '/auth/login', {
      body: { email: TEST_USERS.tenantB.email, password: TEST_USERS.tenantB.password },
    });
    assert.strictEqual(loginB.status, 200);
    tenantBToken = loginB.body.data.token;

    // 查詢平台統計
    const statsRes = await apiJson('GET', '/admin/stats', { token: adminToken });
    assert.strictEqual(statsRes.status, 200);
    assert.ok(statsRes.body.data.users.total_users >= 4);

    recordPass('TC-06 / FR-02 / FR-09 登入驗證、管理員停權阻擋 (403 無 Token) 與統計');
  }

  // ------------------------------------------------------------------
  // 3. FR-03 公用電表、房間建立與公電分攤比例防呆
  // ------------------------------------------------------------------
  let sharedMeterA, room301, room302;
  {
    const smRes = await apiJson('POST', '/shared-meters', {
      token: landlordToken,
      body: { meter_name: `公電表A_${RUN_ID}`, description: '三樓走廊與洗衣機公電' },
    });
    assert.strictEqual(smRes.status, 201);
    sharedMeterA = smRes.body.data;

    // 建立房 301 (TC-02 規格數值：租金 8000、水費 100、電價 5.00、公電 A 比例 0.2500)
    const r301Res = await apiJson('POST', '/rooms', {
      token: landlordToken,
      body: {
        property_name: `測試公寓_${RUN_ID}`,
        room_number: '301',
        base_rent: 8000,
        electricity_rate: 5.0,
        water_fee: 100,
        shared_meters: [{ shared_meter_id: sharedMeterA.shared_meter_id, split_ratio: 0.25 }],
      },
    });
    assert.strictEqual(r301Res.status, 201);
    room301 = r301Res.body.data;

    // 同房東物件+房號重複 -> 409
    const dupRoomRes = await apiJson('POST', '/rooms', {
      token: landlordToken,
      body: {
        property_name: `測試公寓_${RUN_ID}`,
        room_number: '301',
        base_rent: 8000,
        electricity_rate: 5.0,
        water_fee: 100,
      },
    });
    assert.strictEqual(dupRoomRes.status, 409);

    // 公電比例累計超過 1.0000 (0.25 + 0.80 = 1.05) -> 400 且不可建立房間
    const overRatioRes = await apiJson('POST', '/rooms', {
      token: landlordToken,
      body: {
        property_name: `測試公寓_${RUN_ID}`,
        room_number: '302',
        base_rent: 7500,
        electricity_rate: 5.0,
        water_fee: 100,
        shared_meters: [{ shared_meter_id: sharedMeterA.shared_meter_id, split_ratio: 0.8 }],
      },
    });
    assert.strictEqual(overRatioRes.status, 400);

    // 以合法比例 0.5000 建立房 302
    const r302Res = await apiJson('POST', '/rooms', {
      token: landlordToken,
      body: {
        property_name: `測試公寓_${RUN_ID}`,
        room_number: '302',
        base_rent: 7500,
        electricity_rate: 5.0,
        water_fee: 100,
        shared_meters: [{ shared_meter_id: sharedMeterA.shared_meter_id, split_ratio: 0.5 }],
      },
    });
    assert.strictEqual(r302Res.status, 201);
    room302 = r302Res.body.data;

    recordPass('FR-03 公用電表、房間建立、409 重複房號與公電比例上限 (<= 1.0000) 防呆');
  }

  // ------------------------------------------------------------------
  // 4. FR-04 & TC-04 合約建立、期初讀數寫入與非空置房防衝突 (409)
  // ------------------------------------------------------------------
  let contract301, contract302;
  {
    // 房 301 簽約給房客 A，期初度數 1250.5 (對應 TC-01 與 TC-02)
    const c301Res = await apiJson('POST', '/contracts', {
      token: landlordToken,
      body: {
        room_id: room301.room_id,
        tenant_email: TEST_USERS.tenantA.email,
        start_date: TEST_DATES.contractStartDate,
        end_date: TEST_DATES.contractEndDate,
        deposit_amount: 16000,
        initial_meter_reading: 1250.5,
      },
    });
    assert.strictEqual(c301Res.status, 201);
    assert.strictEqual(c301Res.body.data.room.status, 'OCCUPIED');
    assert.strictEqual(c301Res.body.data.initial_reading.is_initial, true);
    assert.strictEqual(parseFloat(c301Res.body.data.initial_reading.reading_value), 1250.5);
    contract301 = c301Res.body.data.contract;

    // 房 302 簽約給房客 B，期初度數 500.0
    const c302Res = await apiJson('POST', '/contracts', {
      token: landlordToken,
      body: {
        room_id: room302.room_id,
        tenant_email: TEST_USERS.tenantB.email,
        start_date: TEST_DATES.contractStartDate,
        end_date: TEST_DATES.contractEndDate,
        deposit_amount: 15000,
        initial_meter_reading: 500.0,
      },
    });
    assert.strictEqual(c302Res.status, 201);
    contract302 = c302Res.body.data.contract;

    // TC-04: 嘗試對已有 ACTIVE 租約的房 302 再次建立租約 (使用無約房客 C 確保直擊資料庫 23505 唯一索引) -> HTTP 409
    const dupContractRes = await apiJson('POST', '/contracts', {
      token: landlordToken,
      body: {
        room_id: room302.room_id,
        tenant_email: TEST_USERS.tenantC.email,
        start_date: TEST_DATES.contractStartDate,
        end_date: TEST_DATES.contractEndDate,
        deposit_amount: 15000,
        initial_meter_reading: 510.0,
      },
    });
    assert.strictEqual(dupContractRes.status, 409);
    assert.ok(
      dupContractRes.body.message.includes('目前已有生效中的租約'),
      `預期 TC-04 命中同房重複租約 23505，實際訊息：${dupContractRes.body.message}`
    );

    recordPass('TC-04 / FR-04 簽約交易、房間轉 OCCUPIED、期初讀數與重複有效租約 409 阻擋');
  }

  // ------------------------------------------------------------------
  // 5. FR-05 & TC-01 電表倒退攔截、檔案格式防呆、Supabase 上傳與重複抄表 409
  // ------------------------------------------------------------------
  {
    // 非法圖片格式 (.txt) -> 400
    const badMime = await apiMultipart('/meter-readings', {
      token: tenantAToken,
      fields: {
        room_id: room301.room_id,
        billing_month: TEST_DATES.currentMonth,
        current_reading: '1350.5',
      },
      file: {
        fieldName: 'meter_photo',
        buffer: Buffer.from('not an image'),
        mimeType: 'text/plain',
        filename: 'fake.txt',
      },
    });
    assert.strictEqual(badMime.status, 400);

    // TC-01: 房客 A 上傳低於上期讀數 (1240.0 < 1250.5) -> 400 且無新增紀錄
    const rollbackRes = await apiMultipart('/meter-readings', {
      token: tenantAToken,
      fields: {
        room_id: room301.room_id,
        billing_month: TEST_DATES.currentMonth,
        current_reading: '1240.0',
      },
      file: {
        fieldName: 'meter_photo',
        buffer: TINY_PNG_BUFFER,
        mimeType: 'image/png',
        filename: 'meter_rollback.png',
      },
    });
    assert.strictEqual(rollbackRes.status, 400);
    assert.ok(
      rollbackRes.body.message.includes('本期電表度數不可小於上期度數'),
      `預期錯誤訊息包含「本期電表度數不可小於上期度數」，實際為：${rollbackRes.body.message}`
    );

    const checkNoInsert = await db.query(
      `SELECT COUNT(*)::INT AS cnt FROM Meter_Readings WHERE room_id = $1 AND is_initial = FALSE;`,
      [room301.room_id]
    );
    assert.strictEqual(checkNoInsert.rows[0].cnt, 0);

    // 越權抄表：房客 B 嘗試抄房 301 -> 403
    const wrongTenantReading = await apiMultipart('/meter-readings', {
      token: tenantBToken,
      fields: {
        room_id: room301.room_id,
        billing_month: TEST_DATES.currentMonth,
        current_reading: '1350.5',
      },
      file: {
        fieldName: 'meter_photo',
        buffer: TINY_PNG_BUFFER,
        mimeType: 'image/png',
        filename: 'meter_unauth.png',
      },
    });
    assert.strictEqual(wrongTenantReading.status, 403);

    // 正常抄表：房客 A 上傳房 301 當月讀數 1350.5 (用電 100.0 度)
    const r301Reading = await apiMultipart('/meter-readings', {
      token: tenantAToken,
      fields: {
        room_id: room301.room_id,
        billing_month: TEST_DATES.currentMonth,
        current_reading: '1350.5',
      },
      file: {
        fieldName: 'meter_photo',
        buffer: TINY_PNG_BUFFER,
        mimeType: 'image/png',
        filename: 'meter_301.png',
      },
    });
    assert.strictEqual(r301Reading.status, 201);
    assert.ok(r301Reading.body.data.photo_url.includes(supabaseBucket));
    const path301 = extractStoragePathFromPublicUrl(r301Reading.body.data.photo_url);
    if (path301) uploadedStoragePaths.push(path301);

    // 同房間同月份重複抄表 -> 409
    const dupReading = await apiMultipart('/meter-readings', {
      token: tenantAToken,
      fields: {
        room_id: room301.room_id,
        billing_month: TEST_DATES.currentMonth,
        current_reading: '1360.0',
      },
      file: {
        fieldName: 'meter_photo',
        buffer: TINY_PNG_BUFFER,
        mimeType: 'image/png',
        filename: 'meter_301_dup.png',
      },
    });
    assert.strictEqual(dupReading.status, 409);

    // 房客 B 上傳房 302 當月讀數 550.0 (用電 50.0 度)
    const r302Reading = await apiMultipart('/meter-readings', {
      token: tenantBToken,
      fields: {
        room_id: room302.room_id,
        billing_month: TEST_DATES.currentMonth,
        current_reading: '550.0',
      },
      file: {
        fieldName: 'meter_photo',
        buffer: TINY_PNG_BUFFER,
        mimeType: 'image/png',
        filename: 'meter_302.png',
      },
    });
    assert.strictEqual(r302Reading.status, 201);
    const path302 = extractStoragePathFromPublicUrl(r302Reading.body.data.photo_url);
    if (path302) uploadedStoragePaths.push(path302);

    recordPass('TC-01 / FR-05 電表倒退 400 攔截、權限驗證、Supabase 照片上傳與重複抄表 409');
  }

  // ------------------------------------------------------------------
  // 6. FR-06 & TC-02 月結帳單自動計算（含公電分攤）與防重複結算 (409)
  // ------------------------------------------------------------------
  let bill301, bill302;
  {
    // TC-02: 房 301 月租 8000、水費 100、獨立用電 100 度×5.00 = 500、公電 A 200 度×5.00×0.25 = 250 -> 總額 8850
    const b301Res = await apiJson('POST', '/bills/generate', {
      token: landlordToken,
      body: {
        contract_id: contract301.contract_id,
        billing_month: TEST_DATES.currentMonth,
        due_date: TEST_DATES.futureDueDate,
        shared_meter_usages: [
          {
            shared_meter_id: sharedMeterA.shared_meter_id,
            total_kwh: 200.0,
            rate: 5.0,
          },
        ],
      },
    });
    assert.strictEqual(b301Res.status, 201);
    bill301 = b301Res.body.data;
    assert.strictEqual(Number(bill301.rent_amount), 8000);
    assert.strictEqual(Number(bill301.water_amount), 100);
    assert.strictEqual(Number(bill301.ind_elec_amount), 500);
    assert.strictEqual(Number(bill301.shared_elec_amount), 250);
    assert.strictEqual(Number(bill301.total_amount), 8850);
    assert.strictEqual(bill301.status, 'UNPAID');

    // 同合約同月份重複出帳 -> 409
    const dupBill = await apiJson('POST', '/bills/generate', {
      token: landlordToken,
      body: {
        contract_id: contract301.contract_id,
        billing_month: TEST_DATES.currentMonth,
        due_date: TEST_DATES.futureDueDate,
        shared_meter_usages: [],
      },
    });
    assert.strictEqual(dupBill.status, 409);

    // 產生房 302 帳單並故意設定已過期 due_date (2020-01-01) 以測試即時逾期更新與 TC-05
    const b302Res = await apiJson('POST', '/bills/generate', {
      token: landlordToken,
      body: {
        contract_id: contract302.contract_id,
        billing_month: TEST_DATES.currentMonth,
        due_date: '2020-01-01',
        shared_meter_usages: [
          {
            shared_meter_id: sharedMeterA.shared_meter_id,
            total_kwh: 200.0,
            rate: 5.0,
          },
        ],
      },
    });
    assert.strictEqual(b302Res.status, 201);
    bill302 = b302Res.body.data;
    // 7500 + 100 + (50*5=250) + (200*5*0.5=500) = 8350
    assert.strictEqual(Number(bill302.total_amount), 8350);

    recordPass('TC-02 / FR-06 月結帳單計算 (獨立電費 500 + 公電 250 = 總額 8850) 與重複結算 409');
  }

  // ------------------------------------------------------------------
  // 7. FR-07 & TC-05 即時逾期判定、角色資料隔離與未授權/越權存取防護
  // ------------------------------------------------------------------
  {
    // 房東查詢帳單列表 -> 觸發即時逾期更新，房 302 變 OVERDUE，房 301 維持 UNPAID
    const landlordBills = await apiJson('GET', '/bills', { token: landlordToken });
    assert.strictEqual(landlordBills.status, 200);
    const found301 = landlordBills.body.data.bills.find((b) => b.bill_id === bill301.bill_id);
    const found302 = landlordBills.body.data.bills.find((b) => b.bill_id === bill302.bill_id);
    assert.strictEqual(found301.status, 'UNPAID');
    assert.strictEqual(found302.status, 'OVERDUE');

    // 房客 A 查詢帳單列表 -> 僅能看到自己的房 301 帳單
    const tenantABills = await apiJson('GET', '/bills', { token: tenantAToken });
    assert.strictEqual(tenantABills.status, 200);
    assert.strictEqual(tenantABills.body.data.bills.length, 1);
    assert.strictEqual(tenantABills.body.data.bills[0].bill_id, bill301.bill_id);

    // TC-05 步驟 1: 未帶 Token 請求 GET /api/v1/bills/:bill_id -> 401
    const noTokenBill = await apiJson('GET', `/bills/${bill302.bill_id}`);
    assert.strictEqual(noTokenBill.status, 401);

    // TC-05 步驟 2: 房客 A 請求屬於房客 B 的帳單 -> 403
    const idorBill = await apiJson('GET', `/bills/${bill302.bill_id}`, { token: tenantAToken });
    assert.strictEqual(idorBill.status, 403);

    // 房客 B 請求自己的帳單 -> 200
    const ownBill = await apiJson('GET', `/bills/${bill302.bill_id}`, { token: tenantBToken });
    assert.strictEqual(ownBill.status, 200);
    assert.strictEqual(ownBill.body.data.status, 'OVERDUE');

    recordPass('TC-05 / FR-07 即時逾期更新 (OVERDUE)、角色隔離與 401/403 越權存取防護');
  }

  // ------------------------------------------------------------------
  // 8. FR-08 & TC-03 房客回報繳費、核退與房東核銷流轉
  // ------------------------------------------------------------------
  {
    // 越權回報：房客 A 嘗試幫房客 B 回報 -> 403
    const unauthPay = await apiJson('PATCH', `/bills/${bill302.bill_id}/pay`, {
      token: tenantAToken,
      body: { account_last_five: '11111' },
    });
    assert.strictEqual(unauthPay.status, 403);

    // TC-03 步驟 1: 房客 A 回報匯款後五碼 54321 -> UNPAID 轉 VERIFYING
    const pay301 = await apiJson('PATCH', `/bills/${bill301.bill_id}/pay`, {
      token: tenantAToken,
      body: {
        account_last_five: '54321',
        paid_at: '2026-12-05T10:30:00+08:00',
      },
    });
    assert.strictEqual(pay301.status, 200);
    assert.strictEqual(pay301.body.data.status, 'VERIFYING');
    assert.strictEqual(pay301.body.data.account_last_five, '54321');
    assert.ok(pay301.body.data.paid_at);

    // 重複回報 -> 409
    const dupPay = await apiJson('PATCH', `/bills/${bill301.bill_id}/pay`, {
      token: tenantAToken,
      body: { account_last_five: '54321' },
    });
    assert.strictEqual(dupPay.status, 409);

    // TC-03 步驟 2: 房東核銷 (APPROVE) -> VERIFYING 轉 PAID 並寫入 verified_at
    const approve301 = await apiJson('PATCH', `/bills/${bill301.bill_id}/verify`, {
      token: landlordToken,
      body: { action: 'APPROVE' },
    });
    assert.strictEqual(approve301.status, 200);
    assert.strictEqual(approve301.body.data.status, 'PAID');
    assert.ok(approve301.body.data.verified_at);
    assert.ok(approve301.body.data.paid_at);

    // 防止重複核銷 -> 409
    const dupApprove = await apiJson('PATCH', `/bills/${bill301.bill_id}/verify`, {
      token: landlordToken,
      body: { action: 'APPROVE' },
    });
    assert.strictEqual(dupApprove.status, 409);

    // 驗證 OVERDUE -> VERIFYING -> REJECT 退回 UNPAID 並寫入 reject_reason
    const pay302 = await apiJson('PATCH', `/bills/${bill302.bill_id}/pay`, {
      token: tenantBToken,
      body: { account_last_five: '98765' },
    });
    assert.strictEqual(pay302.status, 200);
    assert.strictEqual(pay302.body.data.status, 'VERIFYING');

    const reject302 = await apiJson('PATCH', `/bills/${bill302.bill_id}/verify`, {
      token: landlordToken,
      body: { action: 'REJECT', reject_reason: '查無此末五碼入帳紀錄，請重新確認' },
    });
    assert.strictEqual(reject302.status, 200);
    assert.strictEqual(reject302.body.data.status, 'UNPAID');
    assert.strictEqual(reject302.body.data.reject_reason, '查無此末五碼入帳紀錄，請重新確認');

    recordPass('TC-03 / FR-08 房客回報繳費 (VERIFYING)、房東核銷 (PAID) 與退回 (REJECT) 流轉');
  }

  // ------------------------------------------------------------------
  // 9. FR-04 解約流程驗證 (合約轉 TERMINATED，房間改回 VACANT)
  // ------------------------------------------------------------------
  {
    const termRes = await apiJson('PATCH', `/contracts/${contract302.contract_id}/terminate`, {
      token: landlordToken,
    });
    assert.strictEqual(termRes.status, 200);
    assert.strictEqual(termRes.body.data.status, 'TERMINATED');

    const roomsRes = await apiJson('GET', '/rooms', { token: landlordToken });
    const updated302 = roomsRes.body.data.rooms.find((r) => r.room_id === room302.room_id);
    assert.strictEqual(updated302.status, 'VACANT');

    recordPass('FR-04 提前終止租約並同步將房間狀態恢復為 VACANT');
  }

  console.log(`\n🎉 全部 ${results.length} 項自動化驗收測試皆全數通過！`);
}

(async () => {
  let exitCode = 0;
  try {
    await runTests();
  } catch (err) {
    exitCode = 1;
    console.error('\n❌ 測試失敗:', err);
  } finally {
    try {
      await cleanupTestData();
    } catch (cleanupErr) {
      exitCode = 1;
      console.error('❌ 清理測試資料失敗:', cleanupErr);
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await db.pool.end().catch(() => {});
    process.exit(exitCode);
  }
})();
