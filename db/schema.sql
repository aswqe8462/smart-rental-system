-- ==============================================================================
-- 智慧租屋管理與獨立電表分攤系統 (Smart Rental System)
-- PostgreSQL 16 資料庫初始化建表腳本
-- ==============================================================================

-- 啟用 pgcrypto 擴充套件以確保 gen_random_uuid() 支援
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 1. 使用者表 (Users)
-- 包含平台管理員 (ADMIN)、房東 (LANDLORD) 與房客 (TENANT)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(50) NOT NULL,
    phone VARCHAR(15) NOT NULL UNIQUE,
    role VARCHAR(20) NOT NULL DEFAULT 'TENANT' CHECK (role IN ('TENANT', 'LANDLORD', 'ADMIN')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------------------------
-- 2. 房間表 (Rooms)
-- 定義出租物件、房號、租金與電費單價
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Rooms (
    room_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    landlord_id UUID NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    property_name VARCHAR(100) NOT NULL,
    room_number VARCHAR(20) NOT NULL,
    base_rent NUMERIC(10, 0) NOT NULL CHECK (base_rent >= 0),
    electricity_rate NUMERIC(6, 2) NOT NULL CHECK (electricity_rate BETWEEN 1.00 AND 15.00),
    water_fee NUMERIC(8, 0) NOT NULL DEFAULT 0 CHECK (water_fee >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'VACANT' CHECK (status IN ('VACANT', 'OCCUPIED', 'MAINTENANCE')),
    CONSTRAINT uk_rooms_landlord_property_room UNIQUE (landlord_id, property_name, room_number)
);

-- ------------------------------------------------------------------------------
-- 3. 公用電表表 (Shared_Meters)
-- 記錄房東名下的公共區域電表
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Shared_Meters (
    shared_meter_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    landlord_id UUID NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    meter_name VARCHAR(100) NOT NULL,
    description VARCHAR(255)
);

-- ------------------------------------------------------------------------------
-- 4. 房間-公用電表關聯分攤表 (Room_Shared_Meters)
-- 多對多關聯，並記錄各房間對公用電表之分攤權重比例
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Room_Shared_Meters (
    room_id UUID NOT NULL REFERENCES Rooms(room_id) ON DELETE CASCADE,
    shared_meter_id UUID NOT NULL REFERENCES Shared_Meters(shared_meter_id) ON DELETE CASCADE,
    split_ratio NUMERIC(5, 4) NOT NULL CHECK (split_ratio > 0 AND split_ratio <= 1),
    PRIMARY KEY (room_id, shared_meter_id)
);

-- ------------------------------------------------------------------------------
-- 5. 合約表 (Contracts)
-- 房東與房客租約，綁定指定房間
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Contracts (
    contract_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES Rooms(room_id) ON DELETE RESTRICT,
    tenant_id UUID NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    deposit_amount NUMERIC(10, 0) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'TERMINATED')),
    CONSTRAINT chk_contract_dates CHECK (end_date > start_date)
);

-- ------------------------------------------------------------------------------
-- 6. 電表抄表紀錄表 (Meter_Readings)
-- 記錄獨立電表讀數（含起租初始度數 is_initial = TRUE 與各月份抄表）
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Meter_Readings (
    reading_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES Rooms(room_id) ON DELETE RESTRICT,
    recorded_by UUID NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    billing_month CHAR(7) NOT NULL, -- Format: YYYY-MM
    reading_value NUMERIC(10, 1) NOT NULL CHECK (reading_value >= 0),
    photo_url VARCHAR(500),
    is_initial BOOLEAN NOT NULL DEFAULT FALSE,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_reading_billing_month CHECK (billing_month ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

-- ------------------------------------------------------------------------------
-- 7. 每月帳單表 (Monthly_Bills)
-- 彙整租金、水費、獨立電費、公電分攤費用與繳費核銷狀態
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Monthly_Bills (
    bill_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id UUID NOT NULL REFERENCES Contracts(contract_id) ON DELETE RESTRICT,
    reading_id UUID NOT NULL UNIQUE REFERENCES Meter_Readings(reading_id) ON DELETE RESTRICT,
    billing_month CHAR(7) NOT NULL, -- Format: YYYY-MM
    rent_amount NUMERIC(10, 0) NOT NULL CHECK (rent_amount >= 0),
    water_amount NUMERIC(8, 0) NOT NULL CHECK (water_amount >= 0),
    ind_elec_amount NUMERIC(10, 0) NOT NULL DEFAULT 0 CHECK (ind_elec_amount >= 0),
    shared_elec_amount NUMERIC(10, 0) NOT NULL DEFAULT 0 CHECK (shared_elec_amount >= 0),
    total_amount NUMERIC(10, 0) NOT NULL CHECK (total_amount >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'VERIFYING', 'PAID', 'OVERDUE')),
    due_date DATE NOT NULL,
    account_last_five CHAR(5),
    reject_reason VARCHAR(200),
    paid_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ,
    CONSTRAINT uk_bills_contract_month UNIQUE (contract_id, billing_month),
    CONSTRAINT chk_bill_billing_month CHECK (billing_month ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

-- ==============================================================================
-- 專用索引 (Indexes)
-- ==============================================================================

-- 1. 確保同一房間在同一時間內最多僅能存在一筆有效 (ACTIVE) 租約
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_contract 
ON Contracts(room_id) 
WHERE status = 'ACTIVE';

-- 2. 確保同一房間在同一個計費月份中，僅能存在一筆正式抄表紀錄 (is_initial = FALSE)
CREATE UNIQUE INDEX IF NOT EXISTS idx_room_month_reading 
ON Meter_Readings(room_id, billing_month) 
WHERE is_initial = FALSE;

-- 3. 優化帳單繳費狀態與繳費截止日的複合查詢（用於逾期掃描與對帳管理）
CREATE INDEX IF NOT EXISTS idx_bills_status_due_date 
ON Monthly_Bills(status, due_date);

-- ==============================================================================
-- 預設管理者 (ADMIN) 帳號種子資料範例
-- 預設帳號: admin@smartrental.com
-- 預設密碼: Admin123!
-- 密碼雜湊採用 bcryptjs 10 rounds 生成:
-- $2a$10$wT2H5X16f64cOvy9j0j2ve0nI1hP99yBqG65PqJb89.H6zO9rFkgy
-- (若需手動插入可解除下列註解執行，亦可透過 node db/seed_admin.js 腳本寫入)
-- ==============================================================================
/*
INSERT INTO Users (email, password_hash, full_name, phone, role, is_active)
VALUES (
    'admin@smartrental.com',
    '$2a$10$wT2H5X16f64cOvy9j0j2ve0nI1hP99yBqG65PqJb89.H6zO9rFkgy',
    '系統管理員',
    '0900000000',
    'ADMIN',
    TRUE
)
ON CONFLICT (email) DO NOTHING;
*/
