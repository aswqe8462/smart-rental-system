# 智慧租屋管理與獨立電表分攤系統 (Smart Rental Management System)

本檔案為專案全域核心規範與開發指南，後續所有功能開發、資料庫異動及 API 實作均須嚴格遵循本文件定義之標準與架構。

---

## 1. 核心技術棧 (Tech Stack)

- **後端 (Backend)**: Node.js 20 (LTS) + Express 4.x
- **前端 (Frontend)**: React 18 + Vite + Tailwind CSS + Lucide React
- **資料庫 (Database)**: PostgreSQL 16 (託管於 Supabase)
- **認證授權 (Auth)**: JWT (JSON Web Token) + `bcryptjs` 密碼雜湊

---

## 2. 安全與架構最高原則 (Security & Architecture Mandates)

1. **強制使用參數化查詢 (Strict Parameterized Queries)**:
   - 所有的 PostgreSQL 查詢語句，**絕對禁止**以字串拼接（String Concatenation）或字串模板插值（Template Literals `${...}`）方式組裝 SQL。
   - 必須一律使用 `pg` 的參數化語法（即 `$1, $2, $3...` 佔位符配合 values 陣列），杜絕 SQL Injection 漏洞。
2. **API 統一前綴 (API Prefix)**:
   - 所有後端商業邏輯與 RESTful API 端點必須統一以 `/api/v1` 為路徑前綴（例如：`/api/v1/auth/login`、`/api/v1/rooms`、`/api/v1/bills`）。
3. **JWT Token 效期 (Token Expiration)**:
   - JWT 簽發效期**固定嚴格設定為 2 小時 (`expiresIn: '2h'`)**。
   - 所有受保護 API 必須透過中介層 `authenticateToken` 與 `requireRoles` 檢驗權限。
4. **密碼安全性 (Password Security)**:
   - 使用者密碼寫入資料庫前，必須透過 `bcryptjs` 進行雜湊處理，雜湊輪數固定為 **10 rounds**。
5. **角色存取控制 (RBAC)**:
   - 系統支援三種角色：`ADMIN`（平台管理員）、`LANDLORD`（房東）、`TENANT`（房客）。
6. **前後端整合與檔案規範**:
   - 前端 API 錯誤與操作回饋統一以 Toast 提示呈現；電表照片上傳至 Supabase Storage 依實際 MIME 保留 `.jpg` 或 `.png` 副檔名。

---

## 3. 資料庫結構定義 (Database Schema)

所有表格主鍵皆統一使用 UUID（預設值為 `gen_random_uuid()`），金額與用電度數一律採用 `NUMERIC` 避免浮點數精度誤差。建表腳本位於 `db/schema.sql`。

### 3.1 七張核心資料表

1. **`Users` (使用者表)**:
   - `user_id` (UUID, PK, DEFAULT gen_random_uuid())
   - `email` (VARCHAR(255), UNIQUE, NOT NULL)
   - `password_hash` (VARCHAR(255), NOT NULL)
   - `full_name` (VARCHAR(50), NOT NULL)
   - `phone` (VARCHAR(15), UNIQUE, NOT NULL)
   - `role` (VARCHAR(20), NOT NULL, DEFAULT 'TENANT', CHECK in `['TENANT', 'LANDLORD', 'ADMIN']`)
   - `is_active` (BOOLEAN, NOT NULL, DEFAULT TRUE)
   - `created_at` (TIMESTAMPTZ, NOT NULL, DEFAULT CURRENT_TIMESTAMP)

2. **`Rooms` (房間表)**:
   - `room_id` (UUID, PK, DEFAULT gen_random_uuid())
   - `landlord_id` (UUID, FK -> Users.user_id, NOT NULL)
   - `property_name` (VARCHAR(100), NOT NULL)
   - `room_number` (VARCHAR(20), NOT NULL)
   - `base_rent` (NUMERIC(10, 0), NOT NULL, CHECK >= 0)
   - `electricity_rate` (NUMERIC(6, 2), NOT NULL, CHECK BETWEEN 1.00 AND 15.00)
   - `water_fee` (NUMERIC(8, 0), NOT NULL, DEFAULT 0, CHECK >= 0)
   - `status` (VARCHAR(20), NOT NULL, DEFAULT 'VACANT', CHECK in `['VACANT', 'OCCUPIED', 'MAINTENANCE']`)
   - 唯一約束: `UNIQUE (landlord_id, property_name, room_number)`

3. **`Shared_Meters` (公用電表表)**:
   - `shared_meter_id` (UUID, PK, DEFAULT gen_random_uuid())
   - `landlord_id` (UUID, FK -> Users.user_id, NOT NULL)
   - `meter_name` (VARCHAR(100), NOT NULL)
   - `description` (VARCHAR(255), NULL)

4. **`Room_Shared_Meters` (房間公電分攤關聯表)**:
   - `room_id` (UUID, FK -> Rooms.room_id ON DELETE CASCADE, NOT NULL)
   - `shared_meter_id` (UUID, FK -> Shared_Meters.shared_meter_id ON DELETE CASCADE, NOT NULL)
   - `split_ratio` (NUMERIC(5, 4), NOT NULL, CHECK > 0 AND <= 1)
   - 複合主鍵: `PRIMARY KEY (room_id, shared_meter_id)`

5. **`Contracts` (租賃合約表)**:
   - `contract_id` (UUID, PK, DEFAULT gen_random_uuid())
   - `room_id` (UUID, FK -> Rooms.room_id, NOT NULL)
   - `tenant_id` (UUID, FK -> Users.user_id, NOT NULL)
   - `start_date` (DATE, NOT NULL)
   - `end_date` (DATE, NOT NULL, CHECK end_date > start_date)
   - `deposit_amount` (NUMERIC(10, 0), NOT NULL, DEFAULT 0, CHECK >= 0)
   - `status` (VARCHAR(20), NOT NULL, DEFAULT 'ACTIVE', CHECK in `['ACTIVE', 'EXPIRED', 'TERMINATED']`)

6. **`Meter_Readings` (電表抄表紀錄表)**:
   - `reading_id` (UUID, PK, DEFAULT gen_random_uuid())
   - `room_id` (UUID, FK -> Rooms.room_id, NOT NULL)
   - `recorded_by` (UUID, FK -> Users.user_id, NOT NULL)
   - `billing_month` (CHAR(7), NOT NULL, 格式: YYYY-MM)
   - `reading_value` (NUMERIC(10, 1), NOT NULL, CHECK >= 0)
   - `photo_url` (VARCHAR(500), NULL)
   - `is_initial` (BOOLEAN, NOT NULL, DEFAULT FALSE)
   - `recorded_at` (TIMESTAMPTZ, NOT NULL, DEFAULT CURRENT_TIMESTAMP)

7. **`Monthly_Bills` (每月帳單表)**:
   - `bill_id` (UUID, PK, DEFAULT gen_random_uuid())
   - `contract_id` (UUID, FK -> Contracts.contract_id, NOT NULL)
   - `reading_id` (UUID, FK -> Meter_Readings.reading_id, UNIQUE, NOT NULL)
   - `billing_month` (CHAR(7), NOT NULL, 格式: YYYY-MM)
   - `rent_amount` (NUMERIC(10, 0), NOT NULL, CHECK >= 0)
   - `water_amount` (NUMERIC(8, 0), NOT NULL, CHECK >= 0)
   - `ind_elec_amount` (NUMERIC(10, 0), NOT NULL, DEFAULT 0, CHECK >= 0)
   - `shared_elec_amount` (NUMERIC(10, 0), NOT NULL, DEFAULT 0, CHECK >= 0)
   - `total_amount` (NUMERIC(10, 0), NOT NULL, CHECK >= 0)
   - `status` (VARCHAR(20), NOT NULL, DEFAULT 'UNPAID', CHECK in `['UNPAID', 'VERIFYING', 'PAID', 'OVERDUE']`)
   - `due_date` (DATE, NOT NULL)
   - `account_last_five` (CHAR(5), NULL)
   - `reject_reason` (VARCHAR(200), NULL)
   - `paid_at` (TIMESTAMPTZ, NULL)
   - `verified_at` (TIMESTAMPTZ, NULL)
   - 唯一約束: `UNIQUE (contract_id, billing_month)`

### 3.2 必要專用索引 (Specific Indexes)

```sql
-- 1. 防呆保證：同一房間同時間至多僅能存在一筆有效 (ACTIVE) 租約
CREATE UNIQUE INDEX idx_one_active_contract ON Contracts(room_id) WHERE status = 'ACTIVE';

-- 2. 抄表唯一性保證：同房間同計費月份僅允許一筆正式抄表 (排除起租初始度數 is_initial = FALSE)
CREATE UNIQUE INDEX idx_room_month_reading ON Meter_Readings(room_id, billing_month) WHERE is_initial = FALSE;

-- 3. 查詢效能優化：針對未繳費與逾期掃描排程的高頻複合查詢
CREATE INDEX idx_bills_status_due_date ON Monthly_Bills(status, due_date);
```

---

## 4. 關鍵業務計算規則 (Business Logic)

1. **電費計算邏輯**:
   - **獨立電表度數**: 當月抄表度數 - 上期抄表度數 (若為起租首月，則扣減 `is_initial = TRUE` 之初始起租度數)。
   - **獨立電費金額**: 當月獨立電表度數 × 該房間設定之每度電費費率 (`Rooms.electricity_rate`)。
   - **公電分攤金額**: 各房間分攤公電度數 = 當月公電度數 × `Room_Shared_Meters.split_ratio`；公電金額 = 分攤度數 × 該房間每度電費費率，計算至整數位四捨五入。
   - **當月帳單總額**: `total_amount = rent_amount + water_amount + ind_elec_amount + shared_elec_amount`。
2. **合約與房間狀態聯動**:
   - 當新合約建立且狀態為 `ACTIVE` 時，房間狀態必須自動更新為 `OCCUPIED`。
   - 當合約到期或手動終止時，房間狀態自動還原為 `VACANT`。
3. **帳單核銷生命週期 (Payment Workflow)**:
   - `UNPAID` (待繳費): 帳單建立之初始狀態。
   - `VERIFYING` (查核中): 房客完成轉帳並回報銀行帳號末五碼 (`account_last_five`)。
   - `PAID` (已繳費): 房東核對款項入帳無誤後確認核銷，記錄 `verified_at` 與 `paid_at`。
   - 核退機制: 若房東對帳發現金額不符，退回至 `UNPAID` 並註記 `reject_reason`。
   - 逾期判定: 查詢帳單或統計時，統一採台灣時區 `Asia/Taipei`（UTC+8）比對，若 `due_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Taipei')::date` 且狀態為 `UNPAID`，即時標記為 `OVERDUE`。

---

## 5. 目錄結構與檔案組織

```
/
├── .gitignore              # 忽略 .env, node_modules, build 等敏感與暫存檔
├── GEMINI.md               # 專案規範與全域指南 (本文件)
├── db/
│   ├── schema.sql          # PostgreSQL 16 完整建表腳本 (7 張表 + 3 索引 + ADMIN 註解範例)
│   └── seed_admin.js       # 管理員帳號 (ADMIN) 獨立種子腳本 (bcryptjs 10 rounds)
├── backend/
│   ├── .env.example        # 後端環境變數範例
│   ├── package.json        # Node.js 20 後端依賴 (Express, pg, bcryptjs, jsonwebtoken 等)
│   └── src/
│       ├── app.js          # Express 應用設定、安全中介層與 /api/v1 路由掛載
│       ├── server.js       # 後端 HTTP 監聽入口
│       ├── config/
│       │   └── db.js       # PostgreSQL Pool 連線配置與參數化查詢封裝
│       ├── middlewares/
│       │   ├── auth.js     # JWT 2小時驗證與 RBAC 權限控管中介層
│       │   └── errorHandler.js # 全域錯誤處理中介層
│       └── routes/
│           └── index.js    # /api/v1 路由主入口
├── frontend/
│   ├── .env.example        # 前端環境變數範例
│   ├── package.json        # 前端依賴 (React 18, Vite, Tailwind CSS, Lucide React)
│   ├── vite.config.js      # Vite 配置 (包含 API 代理至 http://localhost:5000)
│   ├── tailwind.config.js  # Tailwind CSS 配置
│   ├── postcss.config.js   # PostCSS 配置
│   ├── index.html          # HTML 模板入口
│   └── src/
│       ├── App.jsx         # 主應用元件 (儀表板與狀態展示)
│       ├── main.jsx        # React DOM 掛載點
│       └── index.css       # Tailwind 基礎樣式
└── smart_rental/
    └── docsSRS.pdf         # 系統需求規格書原始文件
```
