const db = require('../config/db');
const { supabase, supabaseBucket } = require('../config/supabase');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BILLING_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * 獨立電表抄表與照片上傳 (FR-05)
 * POST /api/v1/meter-readings
 * 同時相容 FR-05 規格欄位名稱 current_reading 與資料表欄位名稱 reading_value
 */
async function createMeterReading(req, res, next) {
  try {
    const userId = req.user.user_id;
    const { room_id, billing_month, current_reading, reading_value } = req.body;
    const rawReading = current_reading !== undefined ? current_reading : reading_value;

    // 1. 基本欄位驗證
    if (
      !room_id ||
      !billing_month ||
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

    if (!BILLING_MONTH_REGEX.test(billing_month)) {
      return res.status(400).json({
        success: false,
        message: '計費月份格式不正確，須為 YYYY-MM (例: 2026-06)',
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

    // 3. 權限檢查：驗證操作者必須為該房間所屬房東或該房間目前 ACTIVE 合約的承租房客
    const roomAuthQuery = `
      SELECT 
        r.room_id, 
        r.landlord_id, 
        r.property_name, 
        r.room_number,
        c.contract_id, 
        c.tenant_id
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

    if (!isLandlord && !isCurrentTenant && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        message: '權限不足：您並非此房間之所屬房東或目前有效合約之承租房客',
      });
    }

    // 4. 度數比較驗證：查詢最新一筆 reading_value (包含 is_initial = TRUE 的期初讀數)
    const latestReadingQuery = `
      SELECT reading_id, reading_value, recorded_at, is_initial, billing_month
      FROM Meter_Readings
      WHERE room_id = $1
      ORDER BY recorded_at DESC, reading_id DESC
      LIMIT 1;
    `;
    const latestReadingRes = await db.query(latestReadingQuery, [room_id]);
    if (latestReadingRes.rows.length > 0) {
      const prevReadingValue = parseFloat(latestReadingRes.rows[0].reading_value);
      if (numReading < prevReadingValue) {
        return res.status(400).json({
          success: false,
          message: `本期電表度數不可小於上期度數 (${prevReadingValue} 度)`,
        });
      }
    }

    // 5. 檢查當期 billing_month 是否已結帳
    const billCheckQuery = `
      SELECT mb.bill_id, mb.status
      FROM Monthly_Bills mb
      JOIN Contracts c ON mb.contract_id = c.contract_id
      WHERE c.room_id = $1 AND mb.billing_month = $2;
    `;
    const billCheckRes = await db.query(billCheckQuery, [room_id, billing_month]);
    if (billCheckRes.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `房間「${roomInfo.property_name} ${roomInfo.room_number}」在計費月份 (${billing_month}) 已產出帳單，無法重複抄表`,
      });
    }

    // 6. 檢查是否已存在當月非初始抄表紀錄 (預先避免唯一索引衝突)
    const duplicateCheckQuery = `
      SELECT reading_id FROM Meter_Readings
      WHERE room_id = $1 AND billing_month = $2 AND is_initial = FALSE;
    `;
    const duplicateCheckRes = await db.query(duplicateCheckQuery, [room_id, billing_month]);
    if (duplicateCheckRes.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `房間「${roomInfo.property_name} ${roomInfo.room_number}」在計費月份 (${billing_month}) 已存在正式抄表紀錄`,
      });
    }

    // 7. 將照片上傳至 Supabase Storage
    const ext = req.file.mimetype === 'image/png' ? 'png' : 'jpg';
    const filePath = `${room_id}/${billing_month}_${Date.now()}.${ext}`;

    if (!supabase) {
      return res.status(500).json({
        success: false,
        message: 'Supabase 客戶端尚未初始化，請檢查環境變數',
      });
    }

    const { error: uploadError } = await supabase.storage
      .from(supabaseBucket)
      .upload(filePath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });

    if (uploadError) {
      console.error('[Supabase Storage Upload Error]', uploadError);
      return res.status(500).json({
        success: false,
        message: `電表照片上傳失敗: ${uploadError.message}`,
      });
    }

    // 取得公開下載/預覽網址
    const { data: publicUrlData } = supabase.storage
      .from(supabaseBucket)
      .getPublicUrl(filePath);
    const photoUrl = publicUrlData.publicUrl;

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
        billing_month,
        numReading,
        photoUrl,
      ]);

      return res.status(201).json({
        success: true,
        message: '抄表度數與照片上傳成功',
        data: result.rows[0],
      });
    } catch (dbErr) {
      // 若資料庫寫入失敗，清除剛上傳之孤兒圖片檔案
      await supabase.storage.from(supabaseBucket).remove([filePath]).catch(() => {});

      // 捕捉唯一索引 idx_room_month_reading 衝突 (23505)
      if (dbErr.code === '23505') {
        return res.status(409).json({
          success: false,
          message: `該房間在計費月份 (${billing_month}) 已存在正式抄表紀錄`,
        });
      }
      throw dbErr;
    }
  } catch (error) {
    next(error);
  }
}

/**
 * 查詢電表抄表歷史紀錄 (依角色過濾)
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
        u_rec.role AS recorded_by_role
      FROM Meter_Readings mr
      JOIN Rooms r ON mr.room_id = r.room_id
      JOIN Users u_rec ON mr.recorded_by = u_rec.user_id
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

    queryText += ` ORDER BY mr.billing_month DESC, mr.recorded_at DESC;`;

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

module.exports = {
  createMeterReading,
  getMeterReadings,
};
