const db = require('../config/db');
const { supabase, supabaseBucket } = require('../config/supabase');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BILLING_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * 取得台灣時區 (Asia/Taipei, UTC+8) 系統當前計費月份 (YYYY-MM)
 */
function getTaipeiCurrentBillingMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  return `${y}-${m}`;
}

/**
 * 從 Supabase Public URL 解析出 Storage 檔案相對路徑
 */
function extractStoragePathFromPublicUrl(photoUrl, bucket) {
  if (!photoUrl || typeof photoUrl !== 'string') return null;
  const marker = `/object/public/${bucket}/`;
  const idx = photoUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = photoUrl.slice(idx + marker.length).split('?')[0];
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}

/**
 * 靜默刪除 Supabase Storage 舊照片（避免失敗阻斷主流程）
 */
async function removeStoragePhotoQuietly(photoUrl) {
  if (!supabase || !photoUrl) return;
  const storagePath = extractStoragePathFromPublicUrl(photoUrl, supabaseBucket);
  if (!storagePath) return;
  try {
    await supabase.storage.from(supabaseBucket).remove([storagePath]);
  } catch (err) {
    console.warn('[Supabase Storage Remove Warning]', err.message);
  }
}

/**
 * 驗證抄表度數是否符合前後期單調遞增原則（依計費月份先後比對，與帳單結算口徑一致）
 */
async function validateReadingRange(roomId, billingMonth, numReading, excludeReadingId = null) {
  // 1. 不可小於上一期（或同月期初）基準度數
  const prevReadingQuery = `
    SELECT reading_id, reading_value, billing_month, is_initial, recorded_at
    FROM Meter_Readings
    WHERE room_id = $1
      AND ($2::uuid IS NULL OR reading_id <> $2::uuid)
      AND (
        billing_month < $3
        OR (billing_month = $3 AND is_initial = TRUE)
      )
    ORDER BY billing_month DESC, recorded_at DESC, is_initial ASC, reading_id DESC
    LIMIT 1;
  `;
  const prevRes = await db.query(prevReadingQuery, [roomId, excludeReadingId, billingMonth]);
  if (prevRes.rows.length > 0) {
    const prevRow = prevRes.rows[0];
    const prevVal = parseFloat(prevRow.reading_value);
    if (numReading < prevVal) {
      return `本期電表度數不可小於上期度數 (${prevVal} 度，月份 ${prevRow.billing_month}${
        prevRow.is_initial ? ' 期初' : ''
      })`;
    }
  }

  // 2. 若已存在更晚月份的正式抄表，不可大於下一期度數
  const nextReadingQuery = `
    SELECT reading_id, reading_value, billing_month, recorded_at
    FROM Meter_Readings
    WHERE room_id = $1
      AND ($2::uuid IS NULL OR reading_id <> $2::uuid)
      AND billing_month > $3
      AND is_initial = FALSE
    ORDER BY billing_month ASC, recorded_at ASC, reading_id ASC
    LIMIT 1;
  `;
  const nextRes = await db.query(nextReadingQuery, [roomId, excludeReadingId, billingMonth]);
  if (nextRes.rows.length > 0) {
    const nextRow = nextRes.rows[0];
    const nextVal = parseFloat(nextRow.reading_value);
    if (numReading > nextVal) {
      return `本期電表度數不可大於後續月份 (${nextRow.billing_month}) 之抄表度數 (${nextVal} 度)`;
    }
  }

  return null;
}

/**
 * 上傳電表照片至 Supabase Storage，回傳 { filePath, photoUrl }
 */
async function uploadMeterPhoto(file, roomId, billingMonth) {
  if (!supabase) {
    const err = new Error('Supabase 客戶端尚未初始化，請檢查環境變數');
    err.statusCode = 500;
    throw err;
  }

  const ext = file.mimetype === 'image/png' ? 'png' : 'jpg';
  const filePath = `${roomId}/${billingMonth}_${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(supabaseBucket)
    .upload(filePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (uploadError) {
    console.error('[Supabase Storage Upload Error]', uploadError);
    const err = new Error(`電表照片上傳失敗: ${uploadError.message}`);
    err.statusCode = 500;
    throw err;
  }

  const { data: publicUrlData } = supabase.storage.from(supabaseBucket).getPublicUrl(filePath);
  return {
    filePath,
    photoUrl: publicUrlData.publicUrl,
  };
}

/**
 * 獨立電表抄表與照片上傳 (FR-05)
 * POST /api/v1/meter-readings
 * 同時相容 FR-05 規格欄位名稱 current_reading 與資料表欄位名稱 reading_value
 * 房客強制鎖定為系統當月 (Asia/Taipei)，且須落在有效合約期間內
 */
async function createMeterReading(req, res, next) {
  try {
    const userId = req.user.user_id;
    const userRole = req.user.role;
    const { room_id, billing_month, current_reading, reading_value } = req.body;
    const rawReading = current_reading !== undefined ? current_reading : reading_value;
    const currentTaipeiMonth = getTaipeiCurrentBillingMonth();

    // 房客未傳 billing_month 時自動採用當月；若傳入非當月則拒絕
    const targetMonth =
      userRole === 'TENANT' && (!billing_month || String(billing_month).trim() === '')
        ? currentTaipeiMonth
        : typeof billing_month === 'string'
          ? billing_month.trim()
          : '';

    // 1. 基本欄位驗證
    if (
      !room_id ||
      !targetMonth ||
      rawReading === undefined ||
      rawReading === null ||
      String(rawReading).trim() === ''
    ) {
      return res.status(400).json({
        success: false,
        message: '請提供必填欄位 (room_id, billing_month, current_reading)',
      });
    }

    if (!UUID_REGEX.test(room_id)) {
      return res.status(400).json({
        success: false,
        message: '房間 ID 格式不正確 (須為 UUID)',
      });
    }

    if (!BILLING_MONTH_REGEX.test(targetMonth)) {
      return res.status(400).json({
        success: false,
        message: '計費月份格式不正確，須為 YYYY-MM (例: 2026-06)',
      });
    }

    if (userRole === 'TENANT' && targetMonth !== currentTaipeiMonth) {
      return res.status(400).json({
        success: false,
        message: `房客僅可上傳當月 (${currentTaipeiMonth}) 之電表抄表，如需補抄其他月份請聯繫房東代抄`,
      });
    }

    const numReading = Number(rawReading);
    if (!Number.isFinite(numReading) || numReading < 0) {
      return res.status(400).json({
        success: false,
        message: '電表讀數 (current_reading) 必須為大於或等於 0 之數值',
      });
    }

    // 2. 檢查照片檔案是否存在
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: '請上傳電表照片檔案 (欄位名稱: meter_photo)',
      });
    }

    // 3. 權限與合約期間檢查：驗證操作者必須為該房間所屬房東或目前 ACTIVE 合約承租房客
    const roomAuthQuery = `
      SELECT 
        r.room_id, 
        r.landlord_id, 
        r.property_name, 
        r.room_number,
        c.contract_id, 
        c.tenant_id,
        to_char(c.start_date, 'YYYY-MM') AS contract_start_ym,
        to_char(c.end_date, 'YYYY-MM') AS contract_end_ym
      FROM Rooms r
      LEFT JOIN Contracts c ON r.room_id = c.room_id AND c.status = 'ACTIVE'
      WHERE r.room_id = $1;
    `;
    const roomAuthRes = await db.query(roomAuthQuery, [room_id]);
    if (roomAuthRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到指定的房間',
      });
    }

    const roomInfo = roomAuthRes.rows[0];
    const isLandlord = roomInfo.landlord_id === userId;
    const isCurrentTenant = roomInfo.tenant_id === userId;

    if (!isLandlord && !isCurrentTenant && userRole !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        message: '權限不足：您並非此房間之所屬房東或目前有效合約之承租房客',
      });
    }

    // 驗證計費月份須落在有效合約起訖月份內（避免寫入合約外月份造成房客查詢不可見）
    if (roomInfo.contract_id) {
      if (targetMonth < roomInfo.contract_start_ym || targetMonth > roomInfo.contract_end_ym) {
        return res.status(400).json({
          success: false,
          message: `計費月份 (${targetMonth}) 不在該房間有效合約期間 (${roomInfo.contract_start_ym} ~ ${roomInfo.contract_end_ym}) 內，無法上傳抄表`,
        });
      }
    } else if (userRole === 'TENANT') {
      return res.status(403).json({
        success: false,
        message: '目前此房間尚無有效租賃合約，無法上傳抄表',
      });
    }

    // 4. 度數比較驗證（依計費月份順序比對上期與下一期）
    const rangeErr = await validateReadingRange(room_id, targetMonth, numReading, null);
    if (rangeErr) {
      return res.status(400).json({
        success: false,
        message: rangeErr,
      });
    }

    // 5. 檢查當期 billing_month 是否已結帳
    const billCheckQuery = `
      SELECT mb.bill_id, mb.status
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      WHERE c.room_id = $1 AND mb.billing_month = $2;
    `;
    const billCheckRes = await db.query(billCheckQuery, [room_id, targetMonth]);
    if (billCheckRes.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `房間「${roomInfo.property_name} ${roomInfo.room_number}」在計費月份 (${targetMonth}) 已產出帳單，無法重複抄表`,
      });
    }

    // 6. 檢查是否已存在當月非初始抄表紀錄 (預先避免唯一索引衝突)
    const duplicateCheckQuery = `
      SELECT reading_id FROM Meter_Readings
      WHERE room_id = $1 AND billing_month = $2 AND is_initial = FALSE;
    `;
    const duplicateCheckRes = await db.query(duplicateCheckQuery, [room_id, targetMonth]);
    if (duplicateCheckRes.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `房間「${roomInfo.property_name} ${roomInfo.room_number}」在計費月份 (${targetMonth}) 已存在正式抄表紀錄`,
      });
    }

    // 7. 將照片上傳至 Supabase Storage
    let uploaded;
    try {
      uploaded = await uploadMeterPhoto(req.file, room_id, targetMonth);
    } catch (uploadErr) {
      return res.status(uploadErr.statusCode || 500).json({
        success: false,
        message: uploadErr.message,
      });
    }

    // 8. 寫入 Meter_Readings 表格 (is_initial = FALSE)
    const insertReadingQuery = `
      INSERT INTO Meter_Readings (room_id, recorded_by, billing_month, reading_value, photo_url, is_initial)
      VALUES ($1, $2, $3, $4, $5, FALSE)
      RETURNING reading_id, room_id, recorded_by, billing_month, reading_value, photo_url, is_initial, recorded_at;
    `;

    try {
      const result = await db.query(insertReadingQuery, [
        room_id,
        userId,
        targetMonth,
        numReading,
        uploaded.photoUrl,
      ]);

      return res.status(201).json({
        success: true,
        message: '抄表度數與照片上傳成功',
        data: result.rows[0],
      });
    } catch (dbErr) {
      // 若資料庫寫入失敗，清除剛上傳之孤兒圖片檔案
      await supabase.storage.from(supabaseBucket).remove([uploaded.filePath]).catch(() => {});

      // 捕捉唯一索引 idx_room_month_reading 衝突 (23505)
      if (dbErr.code === '23505') {
        return res.status(409).json({
          success: false,
          message: `該房間在計費月份 (${targetMonth}) 已存在正式抄表紀錄`,
        });
      }
      throw dbErr;
    }
  } catch (error) {
    next(error);
  }
}

/**
 * 查詢電表抄表歷史紀錄 (依角色過濾，附帶是否已出帳鎖定狀態)
 * GET /api/v1/meter-readings
 */
async function getMeterReadings(req, res, next) {
  try {
    const { role, user_id } = req.user;
    const { room_id, billing_month } = req.query;

    let queryText = `
      SELECT 
        mr.reading_id,
        mr.room_id,
        mr.recorded_by,
        mr.billing_month,
        mr.reading_value,
        mr.photo_url,
        mr.is_initial,
        mr.recorded_at,
        r.property_name,
        r.room_number,
        r.landlord_id,
        u_rec.full_name AS recorded_by_name,
        u_rec.role AS recorded_by_role,
        mb.bill_id,
        (mb.bill_id IS NOT NULL) AS is_billed
      FROM Meter_Readings mr
      JOIN Rooms r ON mr.room_id = r.room_id
      JOIN Users u_rec ON mr.recorded_by = u_rec.user_id
      LEFT JOIN Monthly_Bills mb ON mb.reading_id = mr.reading_id
      WHERE 1=1
    `;
    const params = [];

    // 角色權限邊界過濾
    if (role === 'LANDLORD') {
      params.push(user_id);
      queryText += ` AND r.landlord_id = $${params.length}`;
    } else if (role === 'TENANT') {
      // 房客僅能查看自己承租合約期間內該房間之抄表紀錄，避免跨房客資料外洩
      params.push(user_id);
      queryText += ` AND EXISTS (
        SELECT 1 FROM Contracts c
        WHERE c.room_id = mr.room_id
          AND c.tenant_id = $${params.length}
          AND mr.billing_month >= to_char(c.start_date, 'YYYY-MM')
          AND mr.billing_month <= to_char(c.end_date, 'YYYY-MM')
      )`;
    }

    // 支援依 room_id 篩選
    if (room_id) {
      if (!UUID_REGEX.test(room_id)) {
        return res.status(400).json({
          success: false,
          message: 'room_id 格式不正確 (須為 UUID)',
        });
      }
      params.push(room_id);
      queryText += ` AND mr.room_id = $${params.length}`;
    }

    // 支援依 billing_month 篩選
    if (billing_month) {
      params.push(billing_month);
      queryText += ` AND mr.billing_month = $${params.length}`;
    }

    queryText += ` ORDER BY mr.billing_month DESC, mr.is_initial ASC, mr.recorded_at DESC;`;

    const result = await db.query(queryText, params);

    return res.status(200).json({
      success: true,
      data: {
        total: result.rows.length,
        readings: result.rows,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 修改尚未出帳之電表抄表紀錄（度數必傳、照片選填）
 * PUT /api/v1/meter-readings/:reading_id
 */
async function updateMeterReading(req, res, next) {
  try {
    const userId = req.user.user_id;
    const userRole = req.user.role;
    const { reading_id } = req.params;
    const { current_reading, reading_value } = req.body;
    const rawReading = current_reading !== undefined ? current_reading : reading_value;

    if (!reading_id || !UUID_REGEX.test(reading_id)) {
      return res.status(400).json({
        success: false,
        message: '抄表紀錄 ID 格式不正確 (須為 UUID)',
      });
    }

    if (rawReading === undefined || rawReading === null || String(rawReading).trim() === '') {
      return res.status(400).json({
        success: false,
        message: '請提供欲更新之電表讀數 (current_reading)',
      });
    }

    const numReading = Number(rawReading);
    if (!Number.isFinite(numReading) || numReading < 0) {
      return res.status(400).json({
        success: false,
        message: '電表讀數 (current_reading) 必須為大於或等於 0 之數值',
      });
    }

    // 1. 查詢目標紀錄、所屬房間、有效合約與是否已出帳
    const targetQuery = `
      SELECT
        mr.reading_id,
        mr.room_id,
        mr.recorded_by,
        mr.billing_month,
        mr.reading_value,
        mr.photo_url,
        mr.is_initial,
        r.landlord_id,
        r.property_name,
        r.room_number,
        c.tenant_id AS active_tenant_id,
        mb.bill_id
      FROM Meter_Readings mr
      JOIN Rooms r ON mr.room_id = r.room_id
      LEFT JOIN Contracts c ON r.room_id = c.room_id AND c.status = 'ACTIVE'
      LEFT JOIN Monthly_Bills mb ON mb.reading_id = mr.reading_id
      WHERE mr.reading_id = $1;
    `;
    const targetRes = await db.query(targetQuery, [reading_id]);
    if (targetRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到指定的抄表紀錄',
      });
    }

    const record = targetRes.rows[0];

    if (record.is_initial) {
      return res.status(400).json({
        success: false,
        message: '起租期初基準度數不可修改',
      });
    }

    if (record.bill_id) {
      return res.status(409).json({
        success: false,
        message: '該筆抄表紀錄已產出月結帳單並鎖定，無法修改',
      });
    }

    // 2. 權限檢查
    const isLandlord = record.landlord_id === userId;
    const isActiveTenantOwner =
      record.active_tenant_id === userId && record.recorded_by === userId;

    if (userRole === 'TENANT') {
      if (!isActiveTenantOwner) {
        return res.status(403).json({
          success: false,
          message: '權限不足：房客僅可修改自己登錄且屬目前承租房間之抄表紀錄',
        });
      }
      const currentTaipeiMonth = getTaipeiCurrentBillingMonth();
      if (record.billing_month !== currentTaipeiMonth) {
        return res.status(403).json({
          success: false,
          message: `房客僅可修改當月 (${currentTaipeiMonth}) 尚未出帳之抄表紀錄`,
        });
      }
    } else if (userRole === 'LANDLORD') {
      if (!isLandlord) {
        return res.status(403).json({
          success: false,
          message: '權限不足：您無權修改其他房東房間之抄表紀錄',
        });
      }
    } else if (userRole !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        message: '權限不足',
      });
    }

    // 3. 驗證修改後的度數區間（>= 上期 且 <= 下一期）
    const rangeErr = await validateReadingRange(
      record.room_id,
      record.billing_month,
      numReading,
      reading_id
    );
    if (rangeErr) {
      return res.status(400).json({
        success: false,
        message: rangeErr,
      });
    }

    // 4. 若有重新上傳照片，先上傳新照片至 Supabase Storage
    let uploaded = null;
    let finalPhotoUrl = record.photo_url;
    if (req.file) {
      try {
        uploaded = await uploadMeterPhoto(req.file, record.room_id, record.billing_month);
        finalPhotoUrl = uploaded.photoUrl;
      } catch (uploadErr) {
        return res.status(uploadErr.statusCode || 500).json({
          success: false,
          message: uploadErr.message,
        });
      }
    }

    // 5. 原子性更新（同時防範併發出帳競態）
    const updateQuery = `
      UPDATE Meter_Readings
      SET reading_value = $1,
          photo_url = $2,
          recorded_at = CURRENT_TIMESTAMP
      WHERE reading_id = $3
        AND is_initial = FALSE
        AND NOT EXISTS (
          SELECT 1 FROM Monthly_Bills mb WHERE mb.reading_id = Meter_Readings.reading_id
        )
      RETURNING reading_id, room_id, recorded_by, billing_month, reading_value, photo_url, is_initial, recorded_at;
    `;

    try {
      const updateRes = await db.query(updateQuery, [numReading, finalPhotoUrl, reading_id]);
      if (updateRes.rows.length === 0) {
        if (uploaded) {
          await supabase.storage.from(supabaseBucket).remove([uploaded.filePath]).catch(() => {});
        }
        return res.status(409).json({
          success: false,
          message: '該筆抄表紀錄已產出月結帳單或已遭異動，無法修改',
        });
      }

      // 若成功更換新照片，清除舊照片避免 Storage 殘留
      if (uploaded && record.photo_url && record.photo_url !== finalPhotoUrl) {
        await removeStoragePhotoQuietly(record.photo_url);
      }

      return res.status(200).json({
        success: true,
        message: '抄表紀錄已更新',
        data: updateRes.rows[0],
      });
    } catch (dbErr) {
      if (uploaded) {
        await supabase.storage.from(supabaseBucket).remove([uploaded.filePath]).catch(() => {});
      }
      throw dbErr;
    }
  } catch (error) {
    next(error);
  }
}

/**
 * 收回刪除尚未出帳之電表抄表紀錄（同步清除 Supabase Storage 照片）
 * DELETE /api/v1/meter-readings/:reading_id
 */
async function deleteMeterReading(req, res, next) {
  try {
    const userId = req.user.user_id;
    const userRole = req.user.role;
    const { reading_id } = req.params;

    if (!reading_id || !UUID_REGEX.test(reading_id)) {
      return res.status(400).json({
        success: false,
        message: '抄表紀錄 ID 格式不正確 (須為 UUID)',
      });
    }

    const targetQuery = `
      SELECT
        mr.reading_id,
        mr.room_id,
        mr.recorded_by,
        mr.billing_month,
        mr.photo_url,
        mr.is_initial,
        r.landlord_id,
        c.tenant_id AS active_tenant_id,
        mb.bill_id
      FROM Meter_Readings mr
      JOIN Rooms r ON mr.room_id = r.room_id
      LEFT JOIN Contracts c ON r.room_id = c.room_id AND c.status = 'ACTIVE'
      LEFT JOIN Monthly_Bills mb ON mb.reading_id = mr.reading_id
      WHERE mr.reading_id = $1;
    `;
    const targetRes = await db.query(targetQuery, [reading_id]);
    if (targetRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到指定的抄表紀錄',
      });
    }

    const record = targetRes.rows[0];

    if (record.is_initial) {
      return res.status(400).json({
        success: false,
        message: '起租期初基準度數不可收回刪除',
      });
    }

    if (record.bill_id) {
      return res.status(409).json({
        success: false,
        message: '該筆抄表紀錄已產出月結帳單並鎖定，無法收回刪除',
      });
    }

    // 權限檢查
    const isLandlord = record.landlord_id === userId;
    const isActiveTenantOwner =
      record.active_tenant_id === userId && record.recorded_by === userId;

    if (userRole === 'TENANT') {
      if (!isActiveTenantOwner) {
        return res.status(403).json({
          success: false,
          message: '權限不足：房客僅可收回自己登錄且屬目前承租房間之抄表紀錄',
        });
      }
      const currentTaipeiMonth = getTaipeiCurrentBillingMonth();
      if (record.billing_month !== currentTaipeiMonth) {
        return res.status(403).json({
          success: false,
          message: `房客僅可收回當月 (${currentTaipeiMonth}) 尚未出帳之抄表紀錄`,
        });
      }
    } else if (userRole === 'LANDLORD') {
      if (!isLandlord) {
        return res.status(403).json({
          success: false,
          message: '權限不足：您無權刪除其他房東房間之抄表紀錄',
        });
      }
    } else if (userRole !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        message: '權限不足',
      });
    }

    // 檢查是否有更晚月份已出帳單（避免刪除前期基準影響已結帳帳單度數脈絡）
    const laterBillQuery = `
      SELECT mb.billing_month
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      WHERE c.room_id = $1 AND mb.billing_month > $2
      ORDER BY mb.billing_month ASC
      LIMIT 1;
    `;
    const laterBillRes = await db.query(laterBillQuery, [record.room_id, record.billing_month]);
    if (laterBillRes.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `該房間已有較晚月份 (${laterBillRes.rows[0].billing_month}) 之結算帳單，為維持電表度數連貫性無法刪除此筆前期紀錄`,
      });
    }

    // 原子性刪除（防範併發出帳）
    const deleteQuery = `
      DELETE FROM Meter_Readings
      WHERE reading_id = $1
        AND is_initial = FALSE
        AND NOT EXISTS (
          SELECT 1 FROM Monthly_Bills mb WHERE mb.reading_id = Meter_Readings.reading_id
        )
      RETURNING reading_id, photo_url;
    `;

    try {
      const delRes = await db.query(deleteQuery, [reading_id]);
      if (delRes.rows.length === 0) {
        return res.status(409).json({
          success: false,
          message: '該筆抄表紀錄已產出月結帳單或已被刪除',
        });
      }

      await removeStoragePhotoQuietly(delRes.rows[0].photo_url);

      return res.status(200).json({
        success: true,
        message: '已成功收回刪除該筆抄表紀錄',
        data: { reading_id: delRes.rows[0].reading_id },
      });
    } catch (dbErr) {
      if (dbErr.code === '23503') {
        return res.status(409).json({
          success: false,
          message: '該筆抄表紀錄已關聯月結帳單，無法刪除',
        });
      }
      throw dbErr;
    }
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createMeterReading,
  getMeterReadings,
  updateMeterReading,
  deleteMeterReading,
};
