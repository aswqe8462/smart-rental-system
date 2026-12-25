const db = require('../config/db');

/**
 * 新增房東名下的公用電表 (僅限 LANDLORD)
 * POST /api/v1/shared-meters
 */
async function createSharedMeter(req, res, next) {
  try {
    const { meter_name, description } = req.body;
    const landlordId = req.user.user_id;

    if (!meter_name || typeof meter_name !== 'string' || !meter_name.trim()) {
      return res.status(400).json({
        success: false,
        message: '請提供公用電表名稱 (meter_name)',
      });
    }

    const trimmedName = meter_name.trim();
    const trimmedDesc = description && typeof description === 'string' ? description.trim() : null;

    if (trimmedName.length > 100) {
      return res.status(400).json({
        success: false,
        message: '公用電表名稱長度不可超過 100 字元',
      });
    }

    if (trimmedDesc && trimmedDesc.length > 255) {
      return res.status(400).json({
        success: false,
        message: '公用電表說明長度不可超過 255 字元',
      });
    }

    const insertQuery = `
      INSERT INTO Shared_Meters (landlord_id, meter_name, description)
      VALUES ($1, $2, $3)
      RETURNING shared_meter_id, landlord_id, meter_name, description;
    `;
    const result = await db.query(insertQuery, [landlordId, trimmedName, trimmedDesc]);

    return res.status(201).json({
      success: true,
      message: '公用電表建立成功',
      data: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 查詢該房東名下所有公用電表清單 (僅限 LANDLORD)
 * GET /api/v1/shared-meters
 */
async function getSharedMeters(req, res, next) {
  try {
    const landlordId = req.user.role === 'ADMIN' && req.query.landlord_id 
      ? req.query.landlord_id 
      : req.user.user_id;

    const selectQuery = `
      SELECT 
        sm.shared_meter_id,
        sm.landlord_id,
        sm.meter_name,
        sm.description,
        COALESCE(SUM(rsm.split_ratio), 0) AS total_split_ratio,
        COUNT(rsm.room_id)::INT AS bound_rooms_count
      FROM Shared_Meters sm
      LEFT JOIN Room_Shared_Meters rsm ON sm.shared_meter_id = rsm.shared_meter_id
      WHERE sm.landlord_id = $1
      GROUP BY sm.shared_meter_id
      ORDER BY sm.meter_name ASC;
    `;
    const result = await db.query(selectQuery, [landlordId]);

    return res.status(200).json({
      success: true,
      data: {
        total: result.rows.length,
        shared_meters: result.rows,
      },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createSharedMeter,
  getSharedMeters,
};
