const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

// 密碼規則：8~32 碼，必須包含大小寫英文字母及數字
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,32}$/;

// 台灣手機號碼格式：09 開頭共 10 碼數字
const PHONE_REGEX = /^09\d{8}$/;

// 簡易 Email 格式驗證
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 使用者註冊 (FR-01)
 * POST /api/v1/auth/register
 */
async function register(req, res, next) {
  try {
    const { email, password, full_name, phone, role } = req.body;

    // 1. 欄位存在性與型態檢查
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      typeof full_name !== 'string' ||
      typeof phone !== 'string' ||
      typeof role !== 'string' ||
      !email.trim() ||
      !password ||
      !full_name.trim() ||
      !phone.trim() ||
      !role.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: '請填寫所有必填欄位 (email, password, full_name, phone, role)',
      });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();
    const trimmedName = full_name.trim();

    if (trimmedEmail.length > 255) {
      return res.status(400).json({
        success: false,
        message: '電子信箱長度不可超過 255 字元',
      });
    }

    if (trimmedName.length > 50) {
      return res.status(400).json({
        success: false,
        message: '姓名長度不可超過 50 字元',
      });
    }

    // 2. Email 格式驗證
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      return res.status(400).json({
        success: false,
        message: '電子信箱格式不正確',
      });
    }

    // 3. 密碼格式驗證 (8~32 碼，含大小寫英文與數字)
    if (!PASSWORD_REGEX.test(password)) {
      return res.status(400).json({
        success: false,
        message: '密碼長度須為 8~32 碼，且必須包含大小寫英文字母及數字',
      });
    }

    // 4. 手機號碼驗證 (09XXXXXXXX)
    if (!PHONE_REGEX.test(trimmedPhone)) {
      return res.status(400).json({
        success: false,
        message: '手機號碼格式不正確，須為 09 開頭之 10 碼數字',
      });
    }

    // 5. 角色限制 (公開註冊僅限 TENANT 或 LANDLORD)
    const normalizedRole = role.toUpperCase();
    if (!['TENANT', 'LANDLORD'].includes(normalizedRole)) {
      return res.status(400).json({
        success: false,
        message: '註冊角色僅限 TENANT (房客) 或 LANDLORD (房東)',
      });
    }

    // 6. 檢查 Email 或 Phone 是否已存在 (參數化查詢)
    const existingCheckQuery = `
      SELECT email, phone FROM Users 
      WHERE email = $1 OR phone = $2
    `;
    const existingResult = await db.query(existingCheckQuery, [trimmedEmail, trimmedPhone]);

    if (existingResult.rows.length > 0) {
      const match = existingResult.rows[0];
      if (match.email === trimmedEmail) {
        return res.status(409).json({
          success: false,
          message: '該電子信箱已被註冊',
        });
      }
      if (match.phone === trimmedPhone) {
        return res.status(409).json({
          success: false,
          message: '該手機號碼已被註冊',
        });
      }
    }

    // 7. 密碼雜湊 (bcryptjs 10 rounds)
    const passwordHash = await bcrypt.hash(password, 10);

    // 8. 寫入資料庫 (參數化查詢)
    const insertUserQuery = `
      INSERT INTO Users (email, password_hash, full_name, phone, role)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING user_id, email, full_name, phone, role, is_active, created_at;
    `;
    const insertResult = await db.query(insertUserQuery, [
      trimmedEmail,
      passwordHash,
      trimmedName,
      trimmedPhone,
      normalizedRole,
    ]);

    const newUser = insertResult.rows[0];

    // 9. 簽發 JWT Token (效期依 JWT_EXPIRES_IN 為 2 小時)
    const token = jwt.sign(
      {
        user_id: newUser.user_id,
        email: newUser.email,
        role: newUser.role,
        full_name: newUser.full_name,
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '2h' }
    );

    return res.status(201).json({
      success: true,
      message: '註冊成功',
      data: {
        token,
        user: newUser,
      },
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({
        success: false,
        message: '該電子信箱或手機號碼已被註冊',
      });
    }
    next(error);
  }
}

/**
 * 使用者登入 (FR-02)
 * POST /api/v1/auth/login
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({
        success: false,
        message: '請提供電子信箱與密碼',
      });
    }

    const trimmedEmail = email.trim().toLowerCase();

    // 1. 查詢使用者 (參數化查詢)
    const query = `
      SELECT user_id, email, password_hash, full_name, phone, role, is_active, created_at
      FROM Users
      WHERE email = $1;
    `;
    const result = await db.query(query, [trimmedEmail]);

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: '帳號或密碼錯誤',
      });
    }

    const user = result.rows[0];

    // 2. 驗證密碼
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: '帳號或密碼錯誤',
      });
    }

    // 3. 檢查帳號是否遭停用 (is_active = FALSE 回傳 403 且不發給 Token)
    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: '帳號已被停用，請聯繫系統管理員',
      });
    }

    // 4. 簽發 JWT Token (效期固定 2 小時)
    const token = jwt.sign(
      {
        user_id: user.user_id,
        email: user.email,
        role: user.role,
        full_name: user.full_name,
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '2h' }
    );

    // 移除 password_hash 後回傳
    const { password_hash, ...safeUser } = user;

    return res.status(200).json({
      success: true,
      message: '登入成功',
      data: {
        token,
        user: safeUser,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 取得當前登入者資訊
 * GET /api/v1/auth/me
 */
async function getMe(req, res, next) {
  try {
    const query = `
      SELECT user_id, email, full_name, phone, role, is_active, created_at
      FROM Users
      WHERE user_id = $1;
    `;
    const result = await db.query(query, [req.user.user_id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '找不到該使用者',
      });
    }

    return res.status(200).json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  login,
  getMe,
};
