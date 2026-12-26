const jwt = require('jsonwebtoken');
const db = require('../config/db');

/**
 * JWT 驗證中介軟體
 * 規則：
 * - 未帶或無效/過期 Token 均回傳 HTTP 401
 * - Token 驗證通過後即時確認使用者存在且 is_active = TRUE，遭停權回傳 HTTP 403 (code: 'ACCOUNT_DISABLED')
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : authHeader;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: '未提供身份驗證 Token，存取被拒絕',
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    return res.status(500).json({
      success: false,
      message: '伺服器未配置 JWT_SECRET',
    });
  }

  jwt.verify(token, jwtSecret, async (err, decodedUser) => {
    if (err) {
      return res.status(401).json({
        success: false,
        message: err.name === 'TokenExpiredError'
          ? 'Token 已過期，請重新登入'
          : 'Token 無效，存取被拒絕',
      });
    }

    try {
      const userCheck = await db.query(
        'SELECT user_id, email, full_name, role, is_active FROM Users WHERE user_id = $1 LIMIT 1;',
        [decodedUser.user_id]
      );

      const currentUser = userCheck.rows[0];
      if (!currentUser || currentUser.is_active !== true) {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_DISABLED',
          message: '帳號已被停用，請聯繫系統管理員',
        });
      }

      req.user = {
        ...decodedUser,
        email: currentUser.email,
        full_name: currentUser.full_name,
        role: currentUser.role,
        is_active: currentUser.is_active,
      };
      next();
    } catch (dbErr) {
      next(dbErr);
    }
  });
}

/**
 * 角色權限授權中介軟體 (RBAC)
 * 規則：權限不符回傳 HTTP 403
 * @param  {...string} allowedRoles - 允許的角色清單 ('ADMIN', 'LANDLORD', 'TENANT')
 */
function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: '尚未通過身份驗證',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: '權限不足，無法存取此資源',
      });
    }

    next();
  };
}

module.exports = {
  authenticateToken,
  requireRoles,
};
