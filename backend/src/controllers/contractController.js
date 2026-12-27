const { pool } = require('../config/db');

// UUID 格式正規表達式
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// 日期格式 YYYY-MM-DD 與實際有效曆法日期檢查
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * 建立租賃合約 (FR-04, 僅限 LANDLORD)
 * POST /api/v1/contracts
 */
async function createContract(req, res, next) {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const landlordId = req.user.user_id;
    const {
      room_id,
      tenant_email,
      start_date,
      end_date,
      deposit_amount = 0,
      initial_meter_reading,
    } = req.body;

    // 1. 必填欄位驗證
    if (
      typeof room_id !== 'string' ||
      typeof tenant_email !== 'string' ||
      !tenant_email.trim() ||
      !start_date ||
      !end_date ||
      initial_meter_reading === undefined ||
      initial_meter_reading === null ||
      initial_meter_reading === ''
    ) {
      return res.status(400).json({
        success: false,
        message: '請提供必填欄位 (room_id, tenant_email, start_date, end_date, initial_meter_reading)',
      });
    }

    if (!UUID_REGEX.test(room_id)) {
      return res.status(400).json({
        success: false,
        message: '房間 ID 格式不正確 (須為 UUID)',
      });
    }

    if (!isValidCalendarDate(start_date) || !isValidCalendarDate(end_date)) {
      return res.status(400).json({
        success: false,
        message: '日期格式須為有效之 YYYY-MM-DD',
      });
    }

    if (end_date <= start_date) {
      return res.status(400).json({
        success: false,
        message: '合約結束日期 (end_date) 必須晚於開始日期 (start_date)',
      });
    }

    const numInitialReading = Number(initial_meter_reading);
    if (!Number.isFinite(numInitialReading) || numInitialReading < 0) {
      return res.status(400).json({
        success: false,
        message: '起租初始電表度數 (initial_meter_reading) 必須大於或等於 0',
      });
    }

    const numDeposit = Number(deposit_amount === '' ? 0 : deposit_amount);
    if (!Number.isFinite(numDeposit) || numDeposit < 0) {
      return res.status(400).json({
        success: false,
        message: '押金金額 (deposit_amount) 必須大於或等於 0',
      });
    }

    // 2. 驗證房間存在性與擁有權
    const roomCheckQuery = `
      SELECT room_id, landlord_id, status, property_name, room_number
      FROM Rooms
      WHERE room_id = $1;
    `;
    const roomCheckRes = await client.query(roomCheckQuery, [room_id]);
    if (roomCheckRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到該房間',
      });
    }
    const targetRoom = roomCheckRes.rows[0];
    if (targetRoom.landlord_id !== landlordId) {
      return res.status(403).json({
        success: false,
        message: '權限不足：您無權為其他房東之房間建立租約',
      });
    }
    if (targetRoom.status === 'MAINTENANCE') {
      return res.status(400).json({
        success: false,
        message: '該房間目前處於維修中，無法建立租約',
      });
    }

    // 3. 依 tenant_email 尋找角色為 TENANT 且啟用中的房客帳號
    const tenantCheckQuery = `
      SELECT user_id, email, full_name, phone, role, is_active
      FROM Users
      WHERE email = $1 AND role = 'TENANT' AND is_active = TRUE;
    `;
    const tenantCheckRes = await client.query(tenantCheckQuery, [tenant_email.trim().toLowerCase()]);
    if (tenantCheckRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: `找不到電子信箱為「${tenant_email}」且處於啟用狀態之房客帳號`,
      });
    }
    const targetTenant = tenantCheckRes.rows[0];

    // 4. 開始單一 Transaction 執行三大動作
    await client.query('BEGIN');
    inTransaction = true;

    // 鎖定目標房客帳號並驗證同一房客同時僅能承租一間房間（方案 3-A，避免併發重複簽約）
    await client.query('SELECT user_id FROM Users WHERE user_id = $1 FOR UPDATE;', [
      targetTenant.user_id,
    ]);
    const existingTenantContractRes = await client.query(
      `
        SELECT c.contract_id, r.landlord_id, r.property_name, r.room_number
        FROM Contracts c
        JOIN Rooms r ON c.room_id = r.room_id
        WHERE c.tenant_id = $1 AND c.status = 'ACTIVE'
        LIMIT 1;
      `,
      [targetTenant.user_id]
    );
    if (existingTenantContractRes.rows.length > 0) {
      const existing = existingTenantContractRes.rows[0];
      await client.query('ROLLBACK');
      inTransaction = false;
      const roomDetail =
        existing.landlord_id === landlordId
          ? `「${existing.property_name} ${existing.room_number}」`
          : '其他房間';
      return res.status(409).json({
        success: false,
        message: `房客「${targetTenant.full_name}」目前已承租${roomDetail}，同一房客同時僅能承租一間房間，請先終止原租約後再建立新合約`,
      });
    }

    // (a) 寫入 Contracts 表格 (status = 'ACTIVE')
    const insertContractQuery = `
      INSERT INTO Contracts (room_id, tenant_id, start_date, end_date, deposit_amount, status)
      VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
      RETURNING contract_id, room_id, tenant_id, start_date, end_date, deposit_amount, status;
    `;
    let contractResult;
    try {
      contractResult = await client.query(insertContractQuery, [
        room_id,
        targetTenant.user_id,
        start_date,
        end_date,
        numDeposit,
      ]);
    } catch (insertErr) {
      // 捕捉唯一索引 idx_one_active_contract 衝突 (錯誤碼 23505)
      if (insertErr.code === '23505') {
        await client.query('ROLLBACK');
        inTransaction = false;
        return res.status(409).json({
          success: false,
          message: `該房間「${targetRoom.property_name} ${targetRoom.room_number}」目前已有生效中的租約`,
        });
      }
      throw insertErr;
    }
    const createdContract = contractResult.rows[0];

    // (b) 更新房間狀態為 OCCUPIED
    const updateRoomQuery = `
      UPDATE Rooms
      SET status = 'OCCUPIED'
      WHERE room_id = $1;
    `;
    await client.query(updateRoomQuery, [room_id]);

    // (c) 寫入期初電表讀數至 Meter_Readings (is_initial = TRUE, photo_url = NULL, recorded_by = landlord)
    const billingMonth = start_date.substring(0, 7); // YYYY-MM
    const insertReadingQuery = `
      INSERT INTO Meter_Readings (room_id, recorded_by, billing_month, reading_value, photo_url, is_initial)
      VALUES ($1, $2, $3, $4, NULL, TRUE)
      RETURNING reading_id, room_id, recorded_by, billing_month, reading_value, is_initial, recorded_at;
    `;
    const readingResult = await client.query(insertReadingQuery, [
      room_id,
      landlordId,
      billingMonth,
      numInitialReading,
    ]);
    const initialReading = readingResult.rows[0];

    await client.query('COMMIT');
    inTransaction = false;

    return res.status(201).json({
      success: true,
      message: '租賃合約建立成功，房間已轉為出租中，期初電表讀數已記錄',
      data: {
        contract: createdContract,
        room: {
          room_id: targetRoom.room_id,
          property_name: targetRoom.property_name,
          room_number: targetRoom.room_number,
          status: 'OCCUPIED',
        },
        tenant: {
          user_id: targetTenant.user_id,
          email: targetTenant.email,
          full_name: targetTenant.full_name,
          phone: targetTenant.phone,
        },
        initial_reading: initialReading,
      },
    });
  } catch (error) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
    next(error);
  } finally {
    client.release();
  }
}

/**
 * 查詢合約清單 (LANDLORD 查名下房間合約，TENANT 查自己合約)
 * GET /api/v1/contracts
 */
async function getContracts(req, res, next) {
  try {
    const { role, user_id } = req.user;

    let queryText = `
      SELECT 
        c.contract_id,
        c.room_id,
        c.tenant_id,
        c.start_date,
        c.end_date,
        c.deposit_amount,
        c.status,
        r.property_name,
        r.room_number,
        r.base_rent,
        r.electricity_rate,
        r.water_fee,
        r.landlord_id,
        u_tenant.full_name AS tenant_name,
        u_tenant.email AS tenant_email,
        u_tenant.phone AS tenant_phone,
        u_landlord.full_name AS landlord_name,
        u_landlord.email AS landlord_email,
        u_landlord.phone AS landlord_phone
      FROM Contracts c
      JOIN Rooms r ON c.room_id = r.room_id
      JOIN Users u_tenant ON c.tenant_id = u_tenant.user_id
      JOIN Users u_landlord ON r.landlord_id = u_landlord.user_id
      WHERE 1=1
    `;
    const params = [];

    if (role === 'LANDLORD') {
      params.push(user_id);
      queryText += ` AND r.landlord_id = $${params.length}`;
    } else if (role === 'TENANT') {
      params.push(user_id);
      queryText += ` AND c.tenant_id = $${params.length}`;
    }
    // ADMIN 可以查詢全部，或透過 query 參數過濾

    queryText += ` ORDER BY c.start_date DESC;`;

    const result = await pool.query(queryText, params);

    return res.status(200).json({
      success: true,
      data: {
        total: result.rows.length,
        contracts: result.rows,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 提前終止租約 (僅限所屬 LANDLORD)
 * PATCH /api/v1/contracts/:contract_id/terminate
 */
async function terminateContract(req, res, next) {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const landlordId = req.user.user_id;
    const { contract_id } = req.params;

    if (!contract_id || !UUID_REGEX.test(contract_id)) {
      return res.status(400).json({
        success: false,
        message: '合約 ID 格式不正確 (須為 UUID)',
      });
    }

    // 1. 驗證合約存在性與房東擁有權
    const checkQuery = `
      SELECT c.contract_id, c.room_id, c.status, r.landlord_id, r.property_name, r.room_number
      FROM Contracts c
      JOIN Rooms r ON c.room_id = r.room_id
      WHERE c.contract_id = $1;
    `;
    const checkRes = await client.query(checkQuery, [contract_id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到該合約',
      });
    }

    const contractInfo = checkRes.rows[0];
    if (contractInfo.landlord_id !== landlordId) {
      return res.status(403).json({
        success: false,
        message: '權限不足：您無權終止其他房東之合約',
      });
    }

    if (contractInfo.status !== 'ACTIVE') {
      return res.status(400).json({
        success: false,
        message: '此合約目前非有效中狀態，無法執行終止',
      });
    }

    // 2. 單一 Transaction 執行合約終止與房間狀態還原
    await client.query('BEGIN');
    inTransaction = true;

    const updateContractQuery = `
      UPDATE Contracts
      SET status = 'TERMINATED'
      WHERE contract_id = $1
      RETURNING *;
    `;
    const updateContractRes = await client.query(updateContractQuery, [contract_id]);

    const updateRoomQuery = `
      UPDATE Rooms
      SET status = 'VACANT'
      WHERE room_id = $1
      RETURNING *;
    `;
    await client.query(updateRoomQuery, [contractInfo.room_id]);

    await client.query('COMMIT');
    inTransaction = false;

    return res.status(200).json({
      success: true,
      message: `合約已成功終止，房間「${contractInfo.property_name} ${contractInfo.room_number}」已恢復為空房`,
      data: updateContractRes.rows[0],
    });
  } catch (error) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
    next(error);
  } finally {
    client.release();
  }
}

module.exports = {
  createContract,
  getContracts,
  terminateContract,
};
