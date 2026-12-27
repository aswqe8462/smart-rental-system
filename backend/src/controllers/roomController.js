const { pool } = require('../config/db');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_ROOM_STATUSES = ['VACANT', 'OCCUPIED', 'MAINTENANCE'];

/**
 * 驗證房間基本欄位與公電分攤陣列格式（供 createRoom / updateRoom 共用）
 */
function validateRoomPayload(body) {
  const {
    property_name,
    room_number,
    base_rent,
    electricity_rate,
    water_fee = 0,
    shared_meters = [],
  } = body;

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
    return {
      error: '請提供必填欄位 (property_name, room_number, base_rent, electricity_rate)',
    };
  }

  const trimmedProp = property_name.trim();
  const trimmedRoom = room_number.trim();

  if (trimmedProp.length > 100 || trimmedRoom.length > 20) {
    return {
      error: '物件名稱不可超過 100 字元，房號不可超過 20 字元',
    };
  }

  const numRent = Number(base_rent);
  const numElecRate = Number(electricity_rate);
  const numWaterFee = Number(water_fee === '' ? 0 : water_fee);

  if (!Number.isFinite(numRent) || numRent < 0) {
    return { error: '基本租金 (base_rent) 必須為大於或等於 0 之數值' };
  }

  if (!Number.isFinite(numElecRate) || numElecRate < 1.0 || numElecRate > 15.0) {
    return { error: '每度電費 (electricity_rate) 必須介於 1.00 至 15.00 之間' };
  }

  if (!Number.isFinite(numWaterFee) || numWaterFee < 0) {
    return { error: '固定水費 (water_fee) 必須為大於或等於 0 之數值' };
  }

  if (!Array.isArray(shared_meters)) {
    return { error: 'shared_meters 必須為陣列格式' };
  }

  const seenMeterIds = new Set();
  for (const item of shared_meters) {
    if (!item || typeof item.shared_meter_id !== 'string' || !UUID_REGEX.test(item.shared_meter_id)) {
      return { error: '公用電表 ID (shared_meter_id) 格式不正確，須為 UUID' };
    }
    if (seenMeterIds.has(item.shared_meter_id)) {
      return { error: `同一個房間不可重複綁定相同公用電表 (${item.shared_meter_id})` };
    }
    seenMeterIds.add(item.shared_meter_id);

    const ratio = Number(item.split_ratio);
    if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) {
      return { error: '分攤比例 (split_ratio) 必須大於 0 且小於等於 1.0000' };
    }
  }

  return {
    data: {
      trimmedProp,
      trimmedRoom,
      numRent,
      numElecRate,
      numWaterFee,
      shared_meters,
    },
  };
}

/**
 * 新增房間與公電分攤設定 (FR-03, 僅限 LANDLORD)
 * POST /api/v1/rooms
 */
async function createRoom(req, res, next) {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const landlordId = req.user.user_id;
    const validation = validateRoomPayload(req.body);
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const { trimmedProp, trimmedRoom, numRent, numElecRate, numWaterFee, shared_meters } =
      validation.data;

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

/**
 * 編輯房間費率、狀態與公電分攤設定 (僅限所屬 LANDLORD)
 * PUT /api/v1/rooms/:room_id
 * 修改僅套用於未來新結算之帳單，不影響既有歷史帳單快照
 */
async function updateRoom(req, res, next) {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const landlordId = req.user.user_id;
    const { room_id } = req.params;

    if (!room_id || !UUID_REGEX.test(room_id)) {
      return res.status(400).json({
        success: false,
        message: '房間 ID 格式不正確 (須為 UUID)',
      });
    }

    const validation = validateRoomPayload(req.body);
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const { trimmedProp, trimmedRoom, numRent, numElecRate, numWaterFee, shared_meters } =
      validation.data;

    let requestedStatus = undefined;
    if (req.body.status !== undefined && req.body.status !== null && req.body.status !== '') {
      requestedStatus = String(req.body.status).trim().toUpperCase();
      if (!VALID_ROOM_STATUSES.includes(requestedStatus)) {
        return res.status(400).json({
          success: false,
          message: `房間狀態 (status) 僅限 ${VALID_ROOM_STATUSES.join(', ')}`,
        });
      }
    }

    await client.query('BEGIN');
    inTransaction = true;

    // 1. 鎖定並驗證房間存在性與擁有權
    const roomRes = await client.query(
      `
        SELECT room_id, landlord_id, property_name, room_number, status
        FROM Rooms
        WHERE room_id = $1
        FOR UPDATE;
      `,
      [room_id]
    );
    if (roomRes.rows.length === 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(404).json({
        success: false,
        message: '找不到指定的房間',
      });
    }

    const existingRoom = roomRes.rows[0];
    if (existingRoom.landlord_id !== landlordId) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(403).json({
        success: false,
        message: '權限不足：您無權修改其他房東之房間設定',
      });
    }

    // 2. 驗證房間狀態切換規則（OCCUPIED 必須由合約控管，空房與維修中可互切）
    let finalStatus = existingRoom.status;
    if (requestedStatus !== undefined && requestedStatus !== existingRoom.status) {
      if (existingRoom.status === 'OCCUPIED') {
        await client.query('ROLLBACK');
        inTransaction = false;
        return res.status(400).json({
          success: false,
          message: '出租中房間無法手動變更狀態，請透過終止租約還原空房',
        });
      }
      if (requestedStatus === 'OCCUPIED') {
        await client.query('ROLLBACK');
        inTransaction = false;
        return res.status(400).json({
          success: false,
          message: '無法手動將房間設為出租中，請透過建立租賃合約自動轉為出租中',
        });
      }
      finalStatus = requestedStatus;
    }

    // 3. 檢查物件名稱與房號是否與該房東其他房間衝突
    const dupCheckRes = await client.query(
      `
        SELECT room_id
        FROM Rooms
        WHERE landlord_id = $1
          AND property_name = $2
          AND room_number = $3
          AND room_id <> $4;
      `,
      [landlordId, trimmedProp, trimmedRoom, room_id]
    );
    if (dupCheckRes.rows.length > 0) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(409).json({
        success: false,
        message: `您名下已有其他相同物件名稱 (${trimmedProp}) 與房號 (${trimmedRoom}) 之房間`,
      });
    }

    // 4. 驗證並更新公用電表綁定（排除本房間原本比例後，確認各電表總和 <= 100%）
    const meterNameMap = {};
    if (shared_meters.length > 0) {
      const meterIds = [...new Set(shared_meters.map((m) => m.shared_meter_id))].sort();

      const meterCheckRes = await client.query(
        `
          SELECT shared_meter_id, meter_name
          FROM Shared_Meters
          WHERE shared_meter_id = ANY($1::uuid[]) AND landlord_id = $2
          ORDER BY shared_meter_id ASC
          FOR UPDATE;
        `,
        [meterIds, landlordId]
      );
      if (meterCheckRes.rows.length !== meterIds.length) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return res.status(400).json({
          success: false,
          message: '指定的公用電表不存在或不屬於該房東',
        });
      }

      meterCheckRes.rows.forEach((m) => {
        meterNameMap[m.shared_meter_id] = m.meter_name;
      });

      const otherRatioRes = await client.query(
        `
          SELECT shared_meter_id, COALESCE(SUM(split_ratio), 0)::NUMERIC AS other_total
          FROM Room_Shared_Meters
          WHERE shared_meter_id = ANY($1::uuid[])
            AND room_id <> $2
          GROUP BY shared_meter_id;
        `,
        [meterIds, room_id]
      );
      const otherTotals = {};
      otherRatioRes.rows.forEach((row) => {
        otherTotals[row.shared_meter_id] = parseFloat(row.other_total);
      });

      for (const item of shared_meters) {
        const ratio = Number(item.split_ratio);
        const existingOther = otherTotals[item.shared_meter_id] || 0;
        const newTotalUnits = Math.round(existingOther * 10000) + Math.round(ratio * 10000);
        if (newTotalUnits > 10000) {
          await client.query('ROLLBACK');
          inTransaction = false;
          return res.status(400).json({
            success: false,
            message: `公用電表「${meterNameMap[item.shared_meter_id] || item.shared_meter_id}」其他房間累計分攤比例為 ${(
              existingOther * 100
            ).toFixed(2)}%，加上本次分攤 ${(ratio * 100).toFixed(2)}% 將超過 100.00% 上限`,
          });
        }
      }
    }

    // 5. 更新 Rooms 基本資料與狀態
    const updateRoomRes = await client.query(
      `
        UPDATE Rooms
        SET property_name = $1,
            room_number = $2,
            base_rent = $3,
            electricity_rate = $4,
            water_fee = $5,
            status = $6
        WHERE room_id = $7
        RETURNING room_id, landlord_id, property_name, room_number, base_rent, electricity_rate, water_fee, status;
      `,
      [trimmedProp, trimmedRoom, numRent, numElecRate, numWaterFee, finalStatus, room_id]
    );
    const updatedRoom = updateRoomRes.rows[0];

    // 6. 重建該房間的 Room_Shared_Meters 綁定
    await client.query('DELETE FROM Room_Shared_Meters WHERE room_id = $1;', [room_id]);

    const boundMeters = [];
    for (const item of shared_meters) {
      const rsmRes = await client.query(
        `
          INSERT INTO Room_Shared_Meters (room_id, shared_meter_id, split_ratio)
          VALUES ($1, $2, $3)
          RETURNING room_id, shared_meter_id, split_ratio;
        `,
        [room_id, item.shared_meter_id, Number(item.split_ratio)]
      );
      boundMeters.push({
        ...rsmRes.rows[0],
        meter_name: meterNameMap[item.shared_meter_id] || null,
      });
    }

    await client.query('COMMIT');
    inTransaction = false;

    return res.status(200).json({
      success: true,
      message: '房間與公電分攤設定已更新',
      data: {
        ...updatedRoom,
        shared_meters: boundMeters,
      },
    });
  } catch (error) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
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

module.exports = {
  createRoom,
  getRooms,
  updateRoom,
};
