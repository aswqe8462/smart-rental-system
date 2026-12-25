const jwt = require('jsonwebtoken');

/**
 * JWT 驗證中介軟體
 * 規則：未帶或無效/過期 Token 均回傳 HTTP 401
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

  jwt.verify(token, jwtSecret, (err, decodedUser) => {
    if (err) {
      return res.status(401).json({
        success: false,
        message: err.name === 'TokenExpiredError' 
          ? 'Token 已過期，請重新登入' 
          : 'Token 無效，存取被拒絕',
      });
    }

    req.user = decodedUser;
    next();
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
