const { pool } = require('../config/db');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * 新增房間與公電分攤設定 (FR-03, 僅限 LANDLORD)
 * POST /api/v1/rooms
 */
async function createRoom(req, res, next) {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const landlordId = req.user.user_id;
    const {
      property_name,
      room_number,
      base_rent,
      electricity_rate,
      water_fee = 0,
      shared_meters = [],
    } = req.body;

    // 1. 基本欄位檢查
    if (
      typeof property_name !== 'string' ||
      typeof room_number !== 'string' ||
      !property_name.trim() ||
      !room_number.trim() ||
      base_rent === undefined ||
      base_rent === null ||
      base_rent === '' ||
      electricity_rate === undefined ||
      electricity_rate === null ||
      electricity_rate === ''
    ) {
      return res.status(400).json({
        success: false,
        message: '請提供必填欄位 (property_name, room_number, base_rent, electricity_rate)',
      });
    }

    const trimmedProp = property_name.trim();
    const trimmedRoom = room_number.trim();

    if (trimmedProp.length > 100 || trimmedRoom.length > 20) {
      return res.status(400).json({
        success: false,
        message: '物件名稱不可超過 100 字元，房號不可超過 20 字元',
      });
    }

    const numRent = Number(base_rent);
    const numElecRate = Number(electricity_rate);
    const numWaterFee = Number(water_fee === '' ? 0 : water_fee);

    if (!Number.isFinite(numRent) || numRent < 0) {
      return res.status(400).json({
        success: false,
        message: '基本租金 (base_rent) 必須為大於或等於 0 之數值',
      });
    }

    if (!Number.isFinite(numElecRate) || numElecRate < 1.00 || numElecRate > 15.00) {
      return res.status(400).json({
        success: false,
        message: '每度電費 (electricity_rate) 必須介於 1.00 至 15.00 之間',
      });
    }

    if (!Number.isFinite(numWaterFee) || numWaterFee < 0) {
      return res.status(400).json({
        success: false,
        message: '固定水費 (water_fee) 必須為大於或等於 0 之數值',
      });
    }

    if (!Array.isArray(shared_meters)) {
      return res.status(400).json({
        success: false,
        message: 'shared_meters 必須為陣列格式',
      });
    }

    // 預先檢查 shared_meters 陣列元素格式與重複 ID
    const seenMeterIds = new Set();
    for (const item of shared_meters) {
      if (!item || typeof item.shared_meter_id !== 'string' || !UUID_REGEX.test(item.shared_meter_id)) {
        return res.status(400).json({
          success: false,
          message: '公用電表 ID (shared_meter_id) 格式不正確，須為 UUID',
        });
      }
      if (seenMeterIds.has(item.shared_meter_id)) {
        return res.status(400).json({
          success: false,
          message: `同一個房間不可重複綁定相同公用電表 (${item.shared_meter_id})`,
        });
      }
      seenMeterIds.add(item.shared_meter_id);

      const ratio = Number(item.split_ratio);
      if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) {
        return res.status(400).json({
          success: false,
          message: '分攤比例 (split_ratio) 必須大於 0 且小於等於 1.0000',
        });
      }
    }

    // 2. 開啟單一 Transaction（確保房間唯一性、公電比例上限與寫入具原子性）
    await client.query('BEGIN');
    inTransaction = true;

    // (a) 預先檢查房東名下是否已存在相同的 property_name 與 room_number
    const dupCheckQuery = `
      SELECT room_id FROM Rooms
      WHERE landlord_id = $1 AND property_name = $2 AND room_number = $3;
    `;
    const dupCheckRes = await client.query(dupCheckQuery, [landlordId, trimmedProp, trimmedRoom]);
    if (dupCheckRes.rows.length > 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(409).json({
        success: false,
        message: `您名下已有相同物件名稱 (${trimmedProp}) 與房號 (${trimmedRoom}) 之房間`,
      });
    }

    // (b) 若有傳入 shared_meters 分攤設定，鎖定對應公電表並檢驗上限
    if (shared_meters.length > 0) {
      const meterIds = shared_meters.map((m) => m.shared_meter_id);

      const meterCheckQuery = `
        SELECT shared_meter_id, meter_name
        FROM Shared_Meters
        WHERE shared_meter_id = ANY($1::uuid[]) AND landlord_id = $2
        FOR UPDATE;
      `;
      const meterCheckRes = await client.query(meterCheckQuery, [meterIds, landlordId]);
      if (meterCheckRes.rows.length !== meterIds.length) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return res.status(400).json({
          success: false,
          message: '指定的公用電表不存在或不屬於該房東',
        });
      }

      const ratioSumQuery = `
        SELECT shared_meter_id, COALESCE(SUM(split_ratio), 0)::NUMERIC AS current_total
        FROM Room_Shared_Meters
        WHERE shared_meter_id = ANY($1::uuid[])
        GROUP BY shared_meter_id;
      `;
      const ratioSumRes = await client.query(ratioSumQuery, [meterIds]);
      const currentTotals = {};
      ratioSumRes.rows.forEach((row) => {
        currentTotals[row.shared_meter_id] = parseFloat(row.current_total);
      });

      for (const item of shared_meters) {
        const ratio = Number(item.split_ratio);
        const meterInfo = meterCheckRes.rows.find((m) => m.shared_meter_id === item.shared_meter_id);
        const existing = currentTotals[item.shared_meter_id] || 0;
        const newTotalUnits = Math.round(existing * 10000) + Math.round(ratio * 10000);

        if (newTotalUnits > 10000) {
          await client.query('ROLLBACK');
          inTransaction = false;
          return res.status(400).json({
            success: false,
            message: `公用電表「${meterInfo?.meter_name || item.shared_meter_id}」目前累計分攤比例為 ${(existing * 100).toFixed(2)}%，加上本次分攤 ${(ratio * 100).toFixed(2)}% 將超過 100.00% 上限`,
          });
        }
      }
    }

    // (c) 寫入 Rooms 與 Room_Shared_Meters
    const insertRoomQuery = `
      INSERT INTO Rooms (landlord_id, property_name, room_number, base_rent, electricity_rate, water_fee, status)
      VALUES ($1, $2, $3, $4, $5, $6, 'VACANT')
      RETURNING room_id, landlord_id, property_name, room_number, base_rent, electricity_rate, water_fee, status;
    `;
    const roomResult = await client.query(insertRoomQuery, [
      landlordId,
      trimmedProp,
      trimmedRoom,
      numRent,
      numElecRate,
      numWaterFee,
    ]);
    const createdRoom = roomResult.rows[0];

    const boundMeters = [];
    if (shared_meters.length > 0) {
      for (const item of shared_meters) {
        const insertSharedQuery = `
          INSERT INTO Room_Shared_Meters (room_id, shared_meter_id, split_ratio)
          VALUES ($1, $2, $3)
          RETURNING room_id, shared_meter_id, split_ratio;
        `;
        const rsmRes = await client.query(insertSharedQuery, [
          createdRoom.room_id,
          item.shared_meter_id,
          Number(item.split_ratio),
        ]);
        boundMeters.push(rsmRes.rows[0]);
      }
    }

    await client.query('COMMIT');
    inTransaction = false;

    return res.status(201).json({
      success: true,
      message: '房間建立成功',
      data: {
        ...createdRoom,
        shared_meters: boundMeters,
      },
    });
  } catch (error) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
    // 捕捉 PostgreSQL 唯一約束違反錯誤 (23505)
    if (error.code === '23505') {
      return res.status(409).json({
        success: false,
        message: '該房東名下已有相同物件名稱與房號之房間',
      });
    }
    next(error);
  } finally {
    client.release();
  }
}

/**
 * 查詢該房東名下所有房間清單 (附帶公電分攤資訊)
 * GET /api/v1/rooms
 */
async function getRooms(req, res, next) {
  try {
    const landlordId = req.user.role === 'ADMIN' && req.query.landlord_id
      ? req.query.landlord_id
      : req.user.user_id;

    const query = `
      SELECT 
        r.room_id,
        r.landlord_id,
        r.property_name,
        r.room_number,
        r.base_rent,
        r.electricity_rate,
        r.water_fee,
        r.status,
        COALESCE(
          json_agg(
            json_build_object(
              'shared_meter_id', sm.shared_meter_id,
              'meter_name', sm.meter_name,
              'split_ratio', rsm.split_ratio
            )
          ) FILTER (WHERE sm.shared_meter_id IS NOT NULL),
          '[]'
        ) AS shared_meters
      FROM Rooms r
      LEFT JOIN Room_Shared_Meters rsm ON r.room_id = rsm.room_id
      LEFT JOIN Shared_Meters sm ON rsm.shared_meter_id = sm.shared_meter_id
      WHERE r.landlord_id = $1
      GROUP BY r.room_id
      ORDER BY r.property_name ASC, r.room_number ASC;
    `;
    const result = await pool.query(query, [landlordId]);

    return res.status(200).json({
      success: true,
      data: {
        total: result.rows.length,
        rooms: result.rows,
      },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createRoom,
  getRooms,
};
