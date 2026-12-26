# 智慧租屋管理與獨立電表分攤系統 (Smart Rental Management System)

一套針對小型至中型租屋物件設計的全端租屋管理平台，整合**三角色權限控管（ADMIN／LANDLORD／TENANT）**、**獨立電表抄表與照片佐證**、**公用電表比例分攤**、**透明月結帳單計算**與**匯款末五碼線上核銷／退回流程**。

---

## 系統架構與技術棧

| 層級 | 技術選型 | 說明 |
| --- | --- | --- |
| **前端 (Frontend)** | React 18 + Vite + Tailwind CSS + Lucide React | SPA 架構、Axios 統一攔截 JWT 與 401 自動登出、全域 Toast 回饋 |
| **後端 (Backend)** | Node.js 20 (LTS) + Express 4.x | 統一 `/api/v1` RESTful API、Helmet / CORS 防護、Multer 記憶體圖片驗證 |
| **資料庫 (Database)** | PostgreSQL 16（Supabase 託管） | UUID 主鍵、`NUMERIC` 精確數值運算、全面 `pg` 參數化查詢防 SQL Injection |
| **物件儲存 (Storage)** | Supabase Storage | 儲存房客／房東上傳之電表照片（依 MIME 保留 `.jpg` / `.png`） |
| **認證與授權 (Auth)** | JWT (`expiresIn: 2h`) + `bcryptjs` (10 rounds) | 三角色 RBAC：`ADMIN`、`LANDLORD`、`TENANT` |
| **雲端部署 (Deploy)** | Render（後端）+ Vercel（前端）+ Supabase（DB / Storage） | 支援健康檢查端點、多來源 CORS 與 SPA 路由重寫 |

### 核心業務亮點

- **合約與房間聯動**：於單一 ACID Transaction 建立 `ACTIVE` 合約時，自動將房間轉為 `OCCUPIED` 並寫入起租期初電表度數；終止合約時自動還原為 `VACANT`。
- **電表防倒退與照片佐證**：抄表讀數嚴格比對上期／期初度數禁止倒退，並綁定 JPG/PNG 照片上傳至 Supabase Storage。
- **精確電費計算**：獨立電費與公用電表比例分攤皆採定點整數邏輯四捨五入至整數位，杜絕浮點誤差。
- **帳單核銷與台灣時區逾期判定**：支援 `UNPAID` → `VERIFYING`（回報銀行帳號末五碼）→ `PAID`／核退註記 `reject_reason`，並採 `Asia/Taipei` (UTC+8) 即時判定 `OVERDUE`。

---

## 專案目錄結構

```text
/
├── README.md                   # 專案說明與雲端部署指南（本文件）
├── GEMINI.md                   # 系統開發規範與架構準則
├── db/
│   ├── schema.sql              # PostgreSQL 16 完整建表腳本（7 張表 + 3 專用索引）
│   ├── seed_admin.js           # 預設系統管理員 (ADMIN) 種子腳本
│   └── seed_demo.js            # 老師評分／展示用擬真資料種子腳本（具冪等性）
├── backend/
│   ├── .env.example            # 後端環境變數範本
│   ├── package.json            # 後端依賴與腳本（start / dev / seed:admin / seed:demo）
│   └── src/
│       ├── app.js              # Express 設定、多來源 CORS、/api/v1 路由掛載
│       ├── server.js           # HTTP 伺服器入口
│       ├── config/
│       │   ├── db.js           # PostgreSQL Pool（支援 DATABASE_URL 與拆分環境變數）
│       │   └── supabase.js     # Supabase Storage 客戶端設定
│       ├── controllers/        # 各模組商業邏輯控制器
│       ├── middlewares/        # JWT 驗證、RBAC 權限與全域錯誤處理
│       └── routes/             # /api/v1/* RESTful 路由定義（含 /api/v1/health）
└── frontend/
    ├── .env.example            # 前端環境變數範本
    ├── vercel.json             # Vercel SPA Rewrite 規則（防止子路由重整 404）
    ├── package.json            # 前端依賴與 Vite 腳本
    └── src/
        ├── api/                # Axios Client 與錯誤訊息萃取
        ├── components/         # 共用元件、帳單明細 Modal、圖片燈箱與路由守衛
        ├── context/            # AuthContext 與 ToastContext
        └── pages/              # Auth / Admin / Landlord / Tenant 各角色頁面
```

---

## 本機開發與啟動步驟（Windows PowerShell）

### 1. 前置準備

- 安裝 **Node.js 20 LTS** 以上版本
- 準備一個 **Supabase** 專案（PostgreSQL 16 資料庫 + Storage 公開儲存桶 `meter-photos`）

### 2. 初始化資料庫與管理員帳號

1. 進入 Supabase Dashboard → **SQL Editor**，複製並執行 [db/schema.sql](db/schema.sql) 建立 7 張核心資料表與 3 個專用索引。
2. 進入 Supabase Dashboard → **Storage**，建立名稱為 `meter-photos` 的 Bucket（設為 Public 以便前端顯示電表照片）。
3. 複製後端環境變數範本並填入實際連線設定：

```powershell
Copy-Item backend\.env.example backend\.env
```

4. 安裝後端依賴並寫入預設管理員帳號（`admin@smartrental.com` / `Admin123!`）：

```powershell
cd backend
npm install
npm run seed:admin
```

### 3. 啟動後端伺服器

```powershell
cd backend
npm run dev
```

啟動後預設監聽 `http://localhost:3000`，可存取 `GET http://localhost:3000/api/v1/health` 確認服務正常。

### 4. 啟動前端開發伺服器

另開一個 PowerShell 視窗：

```powershell
Copy-Item frontend\.env.example frontend\.env
cd frontend
npm install
npm run dev
```

啟動後開啟瀏覽器造訪 `http://localhost:5173`。

---

## 評測展示資料腳本（`db/seed_demo.js`）使用方式

專案提供一支專供老師評分與現場展示用的資料灌入腳本 `db/seed_demo.js`，具備以下特性：

- **冪等性防呆**：可重複執行，不會產生重複資料或觸發唯一約束錯誤。
- **不異動管理員**：完全不動到既有 `admin@smartrental.com` 帳號。
- **完整擬真場景**：自動建立 1 位示範房東、2 位示範房客、1 個公用電表、3 間房（201／202 出租中、203 空房）、2 份有效合約、期初與近三月／當月抄表紀錄，以及同時涵蓋 `PAID`、`VERIFYING`、`UNPAID`、`OVERDUE`（含房東退回原因）四種狀態的帳單。

### 執行指令

請先確認 `backend/.env`（或目前 Shell 環境變數）已正確指向目標資料庫的 `DATABASE_URL` 與 `DB_SSL=true`，再執行：

```powershell
# 方式一：於專案根目錄執行
node db/seed_demo.js

# 方式二：於 backend 目錄透過 npm script 執行
cd backend
npm run seed:demo
```

> 建議於雲端部署完成且確認資料庫連線正常後，再手動執行一次灌入示範資料。

### 展示登入帳號清單

腳本執行完畢後亦會於終端機印出下表；前端登入頁下方亦提供「評測用 Demo 帳號快速填入」按鈕方便切換視角：

| 角色 | 電子信箱 | 預設密碼 | 展示重點 |
| --- | --- | --- | --- |
| **ADMIN**（平台管理員） | `admin@smartrental.com` | `Admin123!` | 全站統計與帳號啟用／停用控管（由 `seed_admin.js` 建立） |
| **LANDLORD**（示範房東） | `landlord.demo@smartrental.com` | `Demo123!` | 陽光學苑 201／202／203、公電分攤設定、4 種帳單狀態與核銷／退回 |
| **TENANT**（示範房客 A） | `tenant1.demo@smartrental.com` | `Demo123!` | 201 房：同時含 `PAID`、`VERIFYING`、`UNPAID` 帳單與當月抄表紀錄 |
| **TENANT**（示範房客 B） | `tenant2.demo@smartrental.com` | `Demo123!` | 202 房：含 `OVERDUE` 且具 `reject_reason` 帳單（可演示重新回報後五碼與本月抄表上傳） |

---

## 雲端部署指南（Render 後端 + Vercel 前端）

### 第一步：Supabase 連線字串重要提醒（IPv4 Session Pooler）

> **重要提醒**：Render 免費版環境僅支援 IPv4 出口連線，而 Supabase 預設的 Direct Connection（`db.<project-ref>.supabase.co:5432`）為 IPv6，直接貼入 Render 容易發生 `ENETUNREACH` 連線失敗。

請務必依下列步驟取得 **Session Pooler（IPv4）** 連線字串：
1. 進入 Supabase Dashboard → 點擊上方 **Connect** → 切換至 **Session pooler**（Port `5432`，主機名稱形如 `aws-0-<region>.pooler.supabase.com`）。
2. 複製該連線 URI 並填入實際資料庫密碼，作為 Render 的 `DATABASE_URL`，同時將 `DB_SSL` 設為 `true`。

### 第二步：後端部署至 Render（Web Service）

1. 登入 [Render](https://render.com/)，點擊 **New +** → **Web Service**，連結此 Git 儲存庫。
2. 填寫服務建置設定：
   - **Root Directory**: `backend`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/v1/health`
3. 於 **Environment Variables** 設定所有必要環境變數：

| 環境變數名稱 | 必填 | 範例值 / 說明 |
| --- | :---: | --- |
| `NODE_ENV` | 必填 | `production` |
| `DATABASE_URL` | 必填 | Supabase **Session Pooler (IPv4, Port 5432)** 完整連線字串 |
| `DB_SSL` | 必填 | `true`（啟用 TLS 連線至 Supabase） |
| `JWT_SECRET` | 必填 | 高強度隨機密鑰（建議至少 32 字元） |
| `JWT_EXPIRES_IN` | 必填 | `2h`（系統規範固定為 2 小時） |
| `CLIENT_ORIGIN` | 必填 | 前端網域，支援逗號分隔多來源且會自動去除尾端斜線，例如 `https://your-app.vercel.app,http://localhost:5173` |
| `SUPABASE_URL` | 必填 | `https://<your-project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | 必填 | Supabase Project Settings → API 中的 `service_role` secret key（供後端上傳電表照片） |
| `SUPABASE_BUCKET` | 必填 | `meter-photos` |

> **防休眠喚醒建議**：Render 免費方案閒置 15 分鐘會休眠，可搭配免費監控工具（如 UptimeRobot 或 Cron-job.org）每 10～14 分鐘呼叫免登入的輕量端點 `GET https://<your-render-service>.onrender.com/api/v1/health` 維持常駐。

### 第三步：前端部署至 Vercel

1. 登入 [Vercel](https://vercel.com/)，點擊 **Add New...** → **Project**，匯入此 Git 儲存庫。
2. 填寫建置設定：
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. 於 **Environment Variables** 設定：

| 環境變數名稱 | 必填 | 範例值 / 說明 |
| --- | :---: | --- |
| `VITE_API_BASE_URL` | 必填 | `https://<your-render-service>.onrender.com/api/v1`（請勿漏掉 `/api/v1`） |

4. 點擊 **Deploy** 完成部署。專案內的 [frontend/vercel.json](frontend/vercel.json) 已配置 SPA Rewrite 規則，可確保使用者在 `/landlord/bills`、`/tenant/meter-readings` 等子路由按 `F5` 重新整理時皆能正常載入，不會出現 `404`。

### 第四步：串接前後端 CORS 並驗證上線

1. 取得 Vercel 產生的正式網址（例如 `https://smart-rental-web.vercel.app`）。
2. 回到 Render 服務的 **Environment**，將 `CLIENT_ORIGIN` 更新為該 Vercel 網址（如需同時保留本機測試，可用逗號分隔），儲存並觸發重新部署。
3. 瀏覽器開啟 `https://<your-render-service>.onrender.com/api/v1/health` 確認回傳 `200 OK` 與 `{"status":"ok",...}`，接著進入 Vercel 網址測試登入與各功能流程。
