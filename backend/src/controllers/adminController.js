const db = require('../config/db');

// UUID 格式正規表達式
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * 取得所有使用者列表 (FR-09)
 * GET /api/v1/admin/users
 */
async function getUsers(req, res, next) {
  try {
    const { role, is_active, search } = req.query;

    let queryText = `
      SELECT user_id, email, full_name, phone, role, is_active, created_at
      FROM Users
      WHERE 1=1
    `;
    const params = [];

    if (role) {
      params.push(role.toUpperCase());
      queryText += ` AND role = $${params.length}`;
    }

    if (is_active !== undefined && is_active !== '') {
      if (is_active !== 'true' && is_active !== 'false' && typeof is_active !== 'boolean') {
        return res.status(400).json({
          success: false,
          message: 'is_active 篩選參數須為 true 或 false',
        });
      }
      params.push(is_active === 'true' || is_active === true);
      queryText += ` AND is_active = $${params.length}`;
    }

    if (search) {
      params.push(`%${search.trim()}%`);
      queryText += ` AND (email ILIKE $${params.length} OR full_name ILIKE $${params.length} OR phone ILIKE $${params.length})`;
    }

    queryText += ` ORDER BY created_at DESC;`;

    const result = await db.query(queryText, params);

    return res.status(200).json({
      success: true,
      data: {
        total: result.rows.length,
        users: result.rows,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 取得平台統計資訊 (FR-09)
 * GET /api/v1/admin/stats
 */
async function getStats(req, res, next) {
  try {
    // 統計前先即時同步逾期狀態 (台灣時區 UTC+8)
    await db.query(`
      UPDATE Monthly_Bills
      SET status = 'OVERDUE'
      WHERE status = 'UNPAID'
        AND due_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Taipei')::date;
    `);

    // 1. 使用者角色統計
    const usersCountQuery = `
      SELECT 
        COUNT(*)::INT AS total_users,
        COUNT(CASE WHEN role = 'LANDLORD' THEN 1 END)::INT AS landlords,
        COUNT(CASE WHEN role = 'TENANT' THEN 1 END)::INT AS tenants,
        COUNT(CASE WHEN role = 'ADMIN' THEN 1 END)::INT AS admins,
        COUNT(CASE WHEN is_active = TRUE THEN 1 END)::INT AS active_users,
        COUNT(CASE WHEN is_active = FALSE THEN 1 END)::INT AS inactive_users
      FROM Users;
    `;

    // 2. 房間統計
    const roomsCountQuery = `
      SELECT 
        COUNT(*)::INT AS total_rooms,
        COUNT(CASE WHEN status = 'VACANT' THEN 1 END)::INT AS vacant_rooms,
        COUNT(CASE WHEN status = 'OCCUPIED' THEN 1 END)::INT AS occupied_rooms,
        COUNT(CASE WHEN status = 'MAINTENANCE' THEN 1 END)::INT AS maintenance_rooms
      FROM Rooms;
    `;

    // 3. 有效合約統計
    const contractsCountQuery = `
      SELECT 
        COUNT(*)::INT AS total_contracts,
        COUNT(CASE WHEN status = 'ACTIVE' THEN 1 END)::INT AS active_contracts,
        COUNT(CASE WHEN status = 'EXPIRED' THEN 1 END)::INT AS expired_contracts,
        COUNT(CASE WHEN status = 'TERMINATED' THEN 1 END)::INT AS terminated_contracts
      FROM Contracts;
    `;

    // 4. 帳單統計
    const billsCountQuery = `
      SELECT 
        COUNT(*)::INT AS total_bills,
        COUNT(CASE WHEN status = 'UNPAID' THEN 1 END)::INT AS unpaid_bills,
        COUNT(CASE WHEN status = 'VERIFYING' THEN 1 END)::INT AS verifying_bills,
        COUNT(CASE WHEN status = 'PAID' THEN 1 END)::INT AS paid_bills,
        COUNT(CASE WHEN status = 'OVERDUE' THEN 1 END)::INT AS overdue_bills,
        COALESCE(SUM(total_amount), 0)::NUMERIC AS total_revenue
      FROM Monthly_Bills;
    `;

    const [usersRes, roomsRes, contractsRes, billsRes] = await Promise.all([
      db.query(usersCountQuery),
      db.query(roomsCountQuery),
      db.query(contractsCountQuery),
      db.query(billsCountQuery),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        users: usersRes.rows[0],
        rooms: roomsRes.rows[0],
        contracts: contractsRes.rows[0],
        bills: billsRes.rows[0],
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 啟用 / 停用使用者帳號 (FR-09)
 * PATCH /api/v1/admin/users/:user_id/status
 */
async function updateUserStatus(req, res, next) {
  try {
    const { user_id } = req.params;
    const { is_active } = req.body;

    // 1. UUID 格式驗證
    if (!user_id || !UUID_REGEX.test(user_id)) {
      return res.status(400).json({
        success: false,
        message: '無效的使用者 ID 格式 (須為 UUID)',
      });
    }

    // 2. is_active 參數型態驗證
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: '請提供布林值 is_active (true 或 false)',
      });
    }

    // 3. 安全防護：管理員不可停用自身帳號
    if (req.user.user_id === user_id && !is_active) {
      return res.status(400).json({
        success: false,
        message: '安全保護：管理員不可停用自己的帳號',
      });
    }

    // 4. 更新狀態 (參數化查詢)
    const updateQuery = `
      UPDATE Users
      SET is_active = $1
      WHERE user_id = $2
      RETURNING user_id, email, full_name, phone, role, is_active, created_at;
    `;
    const result = await db.query(updateQuery, [is_active, user_id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到該使用者',
      });
    }

    return res.status(200).json({
      success: true,
      message: `使用者帳號已成功${is_active ? '啟用' : '停用'}`,
      data: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getUsers,
  getStats,
  updateUserStatus,
};
