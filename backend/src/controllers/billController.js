const db = require('../config/db');
const { pool } = require('../config/db');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BILLING_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const LAST_FIVE_REGEX = /^\d{5}$/;
const VALID_BILL_STATUSES = ['UNPAID', 'VERIFYING', 'PAID', 'OVERDUE'];

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * 即時更新逾期狀態 (FR-07)
 * 明確指定台灣時區 Asia/Taipei (UTC+8)，避免雲端資料庫 UTC 時差誤判
 */
async function syncOverdueBills(queryable = db) {
  await queryable.query(`
    UPDATE Monthly_Bills
    SET status = 'OVERDUE'
    WHERE status = 'UNPAID'
      AND due_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Taipei')::date;
  `);
}

/**
 * 執行月結帳單計算與發布 (FR-06, 僅限 LANDLORD)
 * POST /api/v1/bills/generate
 */
async function generateBill(req, res, next) {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const landlordId = req.user.user_id;
    const {
      contract_id,
      billing_month,
      due_date,
      shared_meter_usages = [],
    } = req.body;

    // 1. 基本輸入驗證
    if (
      typeof contract_id !== 'string' ||
      typeof billing_month !== 'string' ||
      typeof due_date !== 'string' ||
      !contract_id.trim() ||
      !billing_month.trim() ||
      !due_date.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: '請提供必填欄位 (contract_id, billing_month, due_date)',
      });
    }

    if (!UUID_REGEX.test(contract_id)) {
      return res.status(400).json({
        success: false,
        message: '合約 ID 格式不正確 (須為 UUID)',
      });
    }

    if (!BILLING_MONTH_REGEX.test(billing_month)) {
      return res.status(400).json({
        success: false,
        message: '計費月份格式不正確，須為 YYYY-MM (例: 2026-11)',
      });
    }

    if (!isValidCalendarDate(due_date)) {
      return res.status(400).json({
        success: false,
        message: '繳費截止日 (due_date) 格式不正確，須為有效之 YYYY-MM-DD',
      });
    }

    if (!Array.isArray(shared_meter_usages)) {
      return res.status(400).json({
        success: false,
        message: 'shared_meter_usages 必須為陣列格式',
      });
    }

    // 預檢 shared_meter_usages 元素格式與重複 ID
    const seenSharedIds = new Set();
    for (const item of shared_meter_usages) {
      if (!item || typeof item.shared_meter_id !== 'string' || !UUID_REGEX.test(item.shared_meter_id)) {
        return res.status(400).json({
          success: false,
          message: '公用電表 ID (shared_meter_id) 格式不正確，須為 UUID',
        });
      }
      if (seenSharedIds.has(item.shared_meter_id)) {
        return res.status(400).json({
          success: false,
          message: `shared_meter_usages 包含重複的公用電表 ID (${item.shared_meter_id})`,
        });
      }
      seenSharedIds.add(item.shared_meter_id);

      const kwh = Number(item.total_kwh);
      if (item.total_kwh === undefined || item.total_kwh === null || item.total_kwh === '' || !Number.isFinite(kwh) || kwh < 0) {
        return res.status(400).json({
          success: false,
          message: '公用電表總用電度數 (total_kwh) 必須為大於或等於 0 之數值',
        });
      }

      if (item.rate !== undefined && item.rate !== null && item.rate !== '') {
        const rate = Number(item.rate);
        if (!Number.isFinite(rate) || rate <= 0) {
          return res.status(400).json({
            success: false,
            message: '公用電表電費單價 (rate) 必須為大於 0 之數值',
          });
        }
      }
    }

    // 2. 開啟單一 ACID Transaction
    await client.query('BEGIN');
    inTransaction = true;

    // (a) 查詢合約與房間資訊並驗證房東權限
    const contractQuery = `
      SELECT
        c.contract_id,
        c.room_id,
        c.tenant_id,
        c.start_date,
        c.end_date,
        c.status AS contract_status,
        r.landlord_id,
        r.property_name,
        r.room_number,
        r.base_rent,
        r.electricity_rate,
        r.water_fee
      FROM Contracts c
      JOIN Rooms r ON c.room_id = r.room_id
      WHERE c.contract_id = $1
      FOR SHARE OF c;
    `;
    const contractRes = await client.query(contractQuery, [contract_id]);
    if (contractRes.rows.length === 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(404).json({
        success: false,
        message: '找不到指定的租賃合約',
      });
    }

    const contract = contractRes.rows[0];
    if (contract.landlord_id !== landlordId) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(403).json({
        success: false,
        message: '權限不足：您無權為其他房東之合約結算帳單',
      });
    }

    if (contract.contract_status !== 'ACTIVE') {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(400).json({
        success: false,
        message: `此合約目前狀態為「${contract.contract_status}」，僅可對有效中 (ACTIVE) 合約進行結算`,
      });
    }

    // (b) 檢查是否已重複結帳 (同 contract_id + billing_month，或同 room_id + billing_month)
    const dupBillQuery = `
      SELECT mb.bill_id
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      WHERE (mb.contract_id = $1 OR c.room_id = $2)
        AND mb.billing_month = $3;
    `;
    const dupBillRes = await client.query(dupBillQuery, [contract_id, contract.room_id, billing_month]);
    if (dupBillRes.rows.length > 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(409).json({
        success: false,
        message: `房間「${contract.property_name} ${contract.room_number}」於 ${billing_month} 已產出月結帳單，不可重複結算`,
      });
    }

    // (c) 查詢當月正式抄表紀錄 (is_initial = FALSE)
    const currentReadingQuery = `
      SELECT reading_id, reading_value, billing_month, photo_url, recorded_at
      FROM Meter_Readings
      WHERE room_id = $1
        AND billing_month = $2
        AND is_initial = FALSE
      LIMIT 1;
    `;
    const currentReadingRes = await client.query(currentReadingQuery, [contract.room_id, billing_month]);
    if (currentReadingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(400).json({
        success: false,
        message: `房間「${contract.property_name} ${contract.room_number}」於 ${billing_month} 尚未有正式電表抄表紀錄，請先完成抄表後再結算`,
      });
    }
    const currentReading = currentReadingRes.rows[0];

    // (d) 查詢上期基準讀數（上期正式抄表或起租初始讀數 is_initial = TRUE）
    const prevReadingQuery = `
      SELECT reading_id, reading_value, billing_month, is_initial, recorded_at
      FROM Meter_Readings
      WHERE room_id = $1
        AND reading_id <> $2
        AND (
          billing_month < $3
          OR (billing_month = $3 AND is_initial = TRUE)
        )
      ORDER BY billing_month DESC, recorded_at DESC, is_initial ASC, reading_id DESC
      LIMIT 1;
    `;
    const prevReadingRes = await client.query(prevReadingQuery, [
      contract.room_id,
      currentReading.reading_id,
      billing_month,
    ]);
    if (prevReadingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(400).json({
        success: false,
        message: '找不到上期或起租期初電表基準讀數，無法計算用電度數',
      });
    }
    const prevReading = prevReadingRes.rows[0];

    const currentVal = parseFloat(currentReading.reading_value);
    const prevVal = parseFloat(prevReading.reading_value);
    const indKwhX10 = Math.round(currentVal * 10) - Math.round(prevVal * 10);
    if (indKwhX10 < 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(400).json({
        success: false,
        message: `本期電表度數 (${currentVal}) 小於上期度數 (${prevVal})，無法結算`,
      });
    }
    const indKwh = indKwhX10 / 10;

    // (e) 查詢該房間綁定之公用電表與分攤比例 (Room_Shared_Meters)
    const boundMetersQuery = `
      SELECT
        rsm.shared_meter_id,
        rsm.split_ratio,
        sm.meter_name
      FROM Room_Shared_Meters rsm
      JOIN Shared_Meters sm ON rsm.shared_meter_id = sm.shared_meter_id
      WHERE rsm.room_id = $1;
    `;
    const boundMetersRes = await client.query(boundMetersQuery, [contract.room_id]);
    const boundMap = new Map();
    for (const row of boundMetersRes.rows) {
      boundMap.set(row.shared_meter_id, {
        shared_meter_id: row.shared_meter_id,
        meter_name: row.meter_name,
        split_ratio: parseFloat(row.split_ratio),
      });
    }

    // 驗證並計算公電分攤：E_shared = ROUND(SUM(total_kwh_i * rate_i * split_ratio_i), 0)
    const roomElecRate = parseFloat(contract.electricity_rate);
    let sharedRawSum = 0;
    const sharedDetails = [];

    for (const usage of shared_meter_usages) {
      const bound = boundMap.get(usage.shared_meter_id);
      if (!bound) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return res.status(400).json({
          success: false,
          message: `公用電表 (${usage.shared_meter_id}) 未綁定於此房間，無法納入公電分攤`,
        });
      }

      const totalKwh = Number(usage.total_kwh);
      const effectiveRate =
        usage.rate !== undefined && usage.rate !== null && usage.rate !== ''
          ? Number(usage.rate)
          : roomElecRate;
      const itemCost = totalKwh * effectiveRate * bound.split_ratio;
      sharedRawSum += itemCost;

      sharedDetails.push({
        shared_meter_id: bound.shared_meter_id,
        meter_name: bound.meter_name,
        total_kwh: totalKwh,
        rate: effectiveRate,
        split_ratio: bound.split_ratio,
        allocated_kwh: Number((totalKwh * bound.split_ratio).toFixed(4)),
        raw_amount: Number(itemCost.toFixed(4)),
      });
    }

    // (f) 精確計算各項金額 (整數位四捨五入，避免二進位浮點誤差)
    const rentAmount = Math.round(parseFloat(contract.base_rent));
    const waterAmount = Math.round(parseFloat(contract.water_fee));
    const rateX100 = Math.round(roomElecRate * 100);
    // ind_elec_amount = ROUND((current - prev) * electricity_rate, 0)
    const indElecAmount = Math.floor((indKwhX10 * rateX100 + 500) / 1000);
    // shared_elec_amount = ROUND(SUM(total_kwh_i * rate_i * split_ratio_i), 0)
    const sharedElecAmount = Math.round(Number(sharedRawSum.toFixed(8)));
    const totalAmount = rentAmount + waterAmount + indElecAmount + sharedElecAmount;

    // (g) 寫入 Monthly_Bills (status = 'UNPAID')
    const insertBillQuery = `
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
        due_date
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'UNPAID', $9)
      RETURNING
        bill_id,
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
        verified_at;
    `;
    const billResult = await client.query(insertBillQuery, [
      contract_id,
      currentReading.reading_id,
      billing_month,
      rentAmount,
      waterAmount,
      indElecAmount,
      sharedElecAmount,
      totalAmount,
      due_date,
    ]);

    await client.query('COMMIT');
    inTransaction = false;

    const createdBill = billResult.rows[0];
    return res.status(201).json({
      success: true,
      message: '月結帳單計算與發布成功',
      data: {
        ...createdBill,
        breakdown: {
          property_name: contract.property_name,
          room_number: contract.room_number,
          prev_reading: prevVal,
          current_reading: currentVal,
          ind_kwh: indKwh,
          electricity_rate: roomElecRate,
          shared_meter_details: sharedDetails,
        },
      },
    });
  } catch (error) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (error.code === '23505') {
      return res.status(409).json({
        success: false,
        message: '該合約或抄表紀錄於此計費月份已產出帳單，不可重複結算',
      });
    }
    next(error);
  } finally {
    client.release();
  }
}

/**
 * 查詢帳單清單與即時逾期狀態判定 (FR-07)
 * GET /api/v1/bills
 */
async function getBills(req, res, next) {
  try {
    const { role, user_id } = req.user;
    const { billing_month, status, room_id, contract_id } = req.query;

    // 1. 查詢前先即時更新逾期狀態 (台灣時區 UTC+8)
    await syncOverdueBills(db);

    // 2. 依角色嚴格隔離資料權限並回傳完整帳單與度數明細
    let queryText = `
      SELECT
        mb.bill_id,
        mb.contract_id,
        mb.reading_id,
        mb.billing_month,
        mb.rent_amount,
        mb.water_amount,
        mb.ind_elec_amount,
        mb.shared_elec_amount,
        mb.total_amount,
        mb.status,
        mb.due_date,
        mb.account_last_five,
        mb.reject_reason,
        mb.paid_at,
        mb.verified_at,
        c.room_id,
        c.tenant_id,
        r.landlord_id,
        r.property_name,
        r.room_number,
        r.electricity_rate,
        u_tenant.full_name AS tenant_name,
        u_tenant.email AS tenant_email,
        u_tenant.phone AS tenant_phone,
        u_landlord.full_name AS landlord_name,
        u_landlord.email AS landlord_email,
        mr.reading_value AS current_reading,
        mr.photo_url AS reading_photo_url,
        mr.recorded_at AS reading_recorded_at,
        prev_mr.reading_value AS prev_reading,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'shared_meter_id', sm.shared_meter_id,
                'meter_name', sm.meter_name,
                'split_ratio', rsm.split_ratio
              )
            )
            FROM Room_Shared_Meters rsm
            JOIN Shared_Meters sm ON rsm.shared_meter_id = sm.shared_meter_id
            WHERE rsm.room_id = r.room_id
          ),
          '[]'
        ) AS shared_meters
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      JOIN Rooms r ON c.room_id = r.room_id
      JOIN Users u_tenant ON c.tenant_id = u_tenant.user_id
      JOIN Users u_landlord ON r.landlord_id = u_landlord.user_id
      JOIN Meter_Readings mr ON mb.reading_id = mr.reading_id
      LEFT JOIN LATERAL (
        SELECT pmr.reading_value
        FROM Meter_Readings pmr
        WHERE pmr.room_id = r.room_id
          AND pmr.reading_id <> mr.reading_id
          AND (
            pmr.billing_month < mb.billing_month
            OR (pmr.billing_month = mb.billing_month AND pmr.is_initial = TRUE)
          )
        ORDER BY pmr.billing_month DESC, pmr.recorded_at DESC, pmr.is_initial ASC, pmr.reading_id DESC
        LIMIT 1
      ) prev_mr ON TRUE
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

    if (billing_month) {
      if (!BILLING_MONTH_REGEX.test(billing_month)) {
        return res.status(400).json({
          success: false,
          message: 'billing_month 篩選格式須為 YYYY-MM',
        });
      }
      params.push(billing_month);
      queryText += ` AND mb.billing_month = $${params.length}`;
    }

    if (status) {
      const normalizedStatus = String(status).toUpperCase();
      if (!VALID_BILL_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({
          success: false,
          message: `status 篩選僅限 ${VALID_BILL_STATUSES.join(', ')}`,
        });
      }
      params.push(normalizedStatus);
      queryText += ` AND mb.status = $${params.length}`;
    }

    if (room_id) {
      if (!UUID_REGEX.test(room_id)) {
        return res.status(400).json({
          success: false,
          message: 'room_id 格式不正確 (須為 UUID)',
        });
      }
      params.push(room_id);
      queryText += ` AND c.room_id = $${params.length}`;
    }

    if (contract_id) {
      if (!UUID_REGEX.test(contract_id)) {
        return res.status(400).json({
          success: false,
          message: 'contract_id 格式不正確 (須為 UUID)',
        });
      }
      params.push(contract_id);
      queryText += ` AND mb.contract_id = $${params.length}`;
    }

    queryText += ` ORDER BY mb.billing_month DESC, mb.due_date DESC;`;

    const result = await db.query(queryText, params);
    const bills = result.rows.map((row) => {
      const curr = row.current_reading !== null ? parseFloat(row.current_reading) : null;
      const prev = row.prev_reading !== null ? parseFloat(row.prev_reading) : null;
      const indKwh =
        curr !== null && prev !== null
          ? (Math.round(curr * 10) - Math.round(prev * 10)) / 10
          : null;
      return {
        ...row,
        ind_kwh: indKwh,
      };
    });

    return res.status(200).json({
      success: true,
      data: {
        total: bills.length,
        bills,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 查詢單筆帳單明細與擁有權驗證 (FR-07 / TC-05 越權存取防護)
 * GET /api/v1/bills/:bill_id
 */
async function getBillById(req, res, next) {
  try {
    const { role, user_id } = req.user;
    const { bill_id } = req.params;

    if (!bill_id || !UUID_REGEX.test(bill_id)) {
      return res.status(400).json({
        success: false,
        message: '帳單 ID 格式不正確 (須為 UUID)',
      });
    }

    // 查詢前即時更新逾期狀態
    await syncOverdueBills(db);

    const query = `
      SELECT
        mb.bill_id,
        mb.contract_id,
        mb.reading_id,
        mb.billing_month,
        mb.rent_amount,
        mb.water_amount,
        mb.ind_elec_amount,
        mb.shared_elec_amount,
        mb.total_amount,
        mb.status,
        mb.due_date,
        mb.account_last_five,
        mb.reject_reason,
        mb.paid_at,
        mb.verified_at,
        c.room_id,
        c.tenant_id,
        r.landlord_id,
        r.property_name,
        r.room_number,
        r.electricity_rate,
        u_tenant.full_name AS tenant_name,
        u_tenant.email AS tenant_email,
        u_tenant.phone AS tenant_phone,
        u_landlord.full_name AS landlord_name,
        u_landlord.email AS landlord_email,
        mr.reading_value AS current_reading,
        mr.photo_url AS reading_photo_url,
        mr.recorded_at AS reading_recorded_at,
        prev_mr.reading_value AS prev_reading,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'shared_meter_id', sm.shared_meter_id,
                'meter_name', sm.meter_name,
                'split_ratio', rsm.split_ratio
              )
            )
            FROM Room_Shared_Meters rsm
            JOIN Shared_Meters sm ON rsm.shared_meter_id = sm.shared_meter_id
            WHERE rsm.room_id = r.room_id
          ),
          '[]'
        ) AS shared_meters
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      JOIN Rooms r ON c.room_id = r.room_id
      JOIN Users u_tenant ON c.tenant_id = u_tenant.user_id
      JOIN Users u_landlord ON r.landlord_id = u_landlord.user_id
      JOIN Meter_Readings mr ON mb.reading_id = mr.reading_id
      LEFT JOIN LATERAL (
        SELECT pmr.reading_value
        FROM Meter_Readings pmr
        WHERE pmr.room_id = r.room_id
          AND pmr.reading_id <> mr.reading_id
          AND (
            pmr.billing_month < mb.billing_month
            OR (pmr.billing_month = mb.billing_month AND pmr.is_initial = TRUE)
          )
        ORDER BY pmr.billing_month DESC, pmr.recorded_at DESC, pmr.is_initial ASC, pmr.reading_id DESC
        LIMIT 1
      ) prev_mr ON TRUE
      WHERE mb.bill_id = $1;
    `;
    const result = await db.query(query, [bill_id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到該筆帳單',
      });
    }

    const bill = result.rows[0];

    // 嚴格擁有權檢查 (TC-05 IDOR 防護)
    if (role === 'TENANT' && bill.tenant_id !== user_id) {
      return res.status(403).json({
        success: false,
        message: '權限不足：您無權存取其他房客之帳單',
      });
    }
    if (role === 'LANDLORD' && bill.landlord_id !== user_id) {
      return res.status(403).json({
        success: false,
        message: '權限不足：您無權存取其他房東之帳單',
      });
    }

    const curr = bill.current_reading !== null ? parseFloat(bill.current_reading) : null;
    const prev = bill.prev_reading !== null ? parseFloat(bill.prev_reading) : null;
    const indKwh =
      curr !== null && prev !== null
        ? (Math.round(curr * 10) - Math.round(prev * 10)) / 10
        : null;

    return res.status(200).json({
      success: true,
      data: {
        ...bill,
        ind_kwh: indKwh,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 房客回報繳費 (FR-08, 僅限該帳單承租房客 TENANT)
 * PATCH /api/v1/bills/:bill_id/pay
 */
async function reportPayment(req, res, next) {
  try {
    const tenantId = req.user.user_id;
    const { bill_id } = req.params;
    const { account_last_five, paid_at } = req.body;

    if (!bill_id || !UUID_REGEX.test(bill_id)) {
      return res.status(400).json({
        success: false,
        message: '帳單 ID 格式不正確 (須為 UUID)',
      });
    }

    if (typeof account_last_five !== 'string' || !LAST_FIVE_REGEX.test(account_last_five.trim())) {
      return res.status(400).json({
        success: false,
        message: '請提供正確的匯款帳號後五碼 (須為 5 位數字)',
      });
    }

    let paidAtTimestamp = new Date().toISOString();
    if (paid_at !== undefined && paid_at !== null && String(paid_at).trim() !== '') {
      const parsedDate = new Date(paid_at);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: '轉帳時間 (paid_at) 格式不正確',
        });
      }
      paidAtTimestamp = parsedDate.toISOString();
    }

    // 1. 查詢帳單與合約擁有權
    const checkQuery = `
      SELECT mb.bill_id, mb.status, c.tenant_id
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      WHERE mb.bill_id = $1;
    `;
    const checkRes = await db.query(checkQuery, [bill_id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到該筆帳單',
      });
    }

    const bill = checkRes.rows[0];
    if (bill.tenant_id !== tenantId) {
      return res.status(403).json({
        success: false,
        message: '權限不足：您僅能回報自己帳單之繳費資訊',
      });
    }

    if (!['UNPAID', 'OVERDUE'].includes(bill.status)) {
      return res.status(409).json({
        success: false,
        message: `此帳單目前狀態為「${bill.status}」，無法重複提交繳費回報`,
      });
    }

    // 2. 更新帳單狀態為 VERIFYING
    const updateQuery = `
      UPDATE Monthly_Bills
      SET
        status = 'VERIFYING',
        account_last_five = $1,
        paid_at = $2,
        reject_reason = NULL
      WHERE bill_id = $3
      RETURNING
        bill_id,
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
        verified_at;
    `;
    const updateRes = await db.query(updateQuery, [
      account_last_five.trim(),
      paidAtTimestamp,
      bill_id,
    ]);

    return res.status(200).json({
      success: true,
      message: '繳費資訊已提交，帳單狀態已更新為查核中 (VERIFYING)',
      data: updateRes.rows[0],
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 房東核銷或退回繳費回報 (FR-08, 僅限所屬 LANDLORD)
 * PATCH /api/v1/bills/:bill_id/verify
 */
async function verifyPayment(req, res, next) {
  try {
    const landlordId = req.user.user_id;
    const { bill_id } = req.params;
    const { action, reject_reason } = req.body;

    if (!bill_id || !UUID_REGEX.test(bill_id)) {
      return res.status(400).json({
        success: false,
        message: '帳單 ID 格式不正確 (須為 UUID)',
      });
    }

    if (typeof action !== 'string' || !['APPROVE', 'REJECT'].includes(action.trim().toUpperCase())) {
      return res.status(400).json({
        success: false,
        message: 'action 必須為 APPROVE 或 REJECT',
      });
    }

    const normalizedAction = action.trim().toUpperCase();
    const trimmedReason = typeof reject_reason === 'string' ? reject_reason.trim() : '';

    if (normalizedAction === 'REJECT') {
      if (!trimmedReason) {
        return res.status(400).json({
          success: false,
          message: '退回繳費回報時必須填寫退回原因 (reject_reason)',
        });
      }
      if (trimmedReason.length > 200) {
        return res.status(400).json({
          success: false,
          message: '退回原因 (reject_reason) 長度不可超過 200 字元',
        });
      }
    }

    // 1. 查詢帳單與房間擁有權
    const checkQuery = `
      SELECT mb.bill_id, mb.status, r.landlord_id
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      JOIN Rooms r ON c.room_id = r.room_id
      WHERE mb.bill_id = $1;
    `;
    const checkRes = await db.query(checkQuery, [bill_id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到該筆帳單',
      });
    }

    const bill = checkRes.rows[0];
    if (bill.landlord_id !== landlordId) {
      return res.status(403).json({
        success: false,
        message: '權限不足：您無權審核其他房東之帳單',
      });
    }

    if (bill.status === 'PAID') {
      return res.status(409).json({
        success: false,
        message: '此帳單已完成核銷 (PAID)，不可重複操作',
      });
    }

    if (bill.status !== 'VERIFYING') {
      return res.status(400).json({
        success: false,
        message: `此帳單目前狀態為「${bill.status}」，僅可審核查核中 (VERIFYING) 之帳單`,
      });
    }

    // 2. 執行核銷 (APPROVE) 或退回 (REJECT)
    if (normalizedAction === 'APPROVE') {
      const approveQuery = `
        UPDATE Monthly_Bills
        SET
          status = 'PAID',
          verified_at = CURRENT_TIMESTAMP,
          paid_at = COALESCE(paid_at, CURRENT_TIMESTAMP),
          reject_reason = NULL
        WHERE bill_id = $1
        RETURNING
          bill_id,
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
          verified_at;
      `;
      const approveRes = await db.query(approveQuery, [bill_id]);
      return res.status(200).json({
        success: true,
        message: '已確認收款並完成帳單核銷 (PAID)',
        data: approveRes.rows[0],
      });
    } else {
      const rejectQuery = `
        UPDATE Monthly_Bills
        SET
          status = 'UNPAID',
          reject_reason = $1,
          verified_at = NULL
        WHERE bill_id = $2
        RETURNING
          bill_id,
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
          verified_at;
      `;
      const rejectRes = await db.query(rejectQuery, [trimmedReason, bill_id]);
      return res.status(200).json({
        success: true,
        message: '已退回繳費回報，帳單已恢復為待繳費 (UNPAID)',
        data: rejectRes.rows[0],
      });
    }
  } catch (error) {
    next(error);
  }
}

module.exports = {
  generateBill,
  getBills,
  getBillById,
  reportPayment,
  verifyPayment,
  syncOverdueBills,
};
