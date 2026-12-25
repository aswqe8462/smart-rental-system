import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Zap, 
  FileText, 
  Users, 
  CheckCircle2, 
  ShieldCheck, 
  ArrowRight,
  Database
} from 'lucide-react';

export default function App() {
  const [healthStatus, setHealthStatus] = useState('檢查中...');
  const [serverOk, setServerOk] = useState(false);

  useEffect(() => {
    fetch('/api/v1/health')
      .then((res) => res.json())
      .then((data) => {
        if (data.status === 'ok') {
          setHealthStatus('後端 API 運作正常 (v1.0.0)');
          setServerOk(true);
        }
      })
      .catch(() => {
        setHealthStatus('等待後端連線 (http://localhost:5000)');
        setServerOk(false);
      });
  }, []);

  const features = [
    {
      title: '智慧獨立電表與分攤',
      desc: '支援每月獨立電表度數計費，以及多房間依權重比例分攤公電費用。',
      icon: Zap,
    },
    {
      title: '合約與房間管理',
      desc: '清晰的房號物件管理，獨佔有效合約防呆機制，起租初始度數追蹤。',
      icon: Building2,
    },
    {
      title: '自動化帳單與對帳',
      desc: '每月租金、水費、電費帳單一鍵計算，房客回報帳號後五碼線上對帳。',
      icon: FileText,
    },
    {
      title: '多角色權限防護',
      desc: '平台管理員、房東與房客三級 RBAC 權限，JWT 2 小時效期安全守護。',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 text-slate-800">
      {/* 導航列 */}
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-200">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <span className="font-bold text-lg text-slate-900 tracking-tight">
                智慧租屋管理
              </span>
              <span className="text-xs ml-2 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium">
                電表分攤系統
              </span>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <div className={`flex items-center space-x-2 text-xs px-3 py-1.5 rounded-full font-medium ${
              serverOk ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}>
              <span className={`w-2 h-2 rounded-full ${serverOk ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              <span>{healthStatus}</span>
            </div>
          </div>
        </div>
      </header>

      {/* 主視覺 Hero 區域 */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center max-w-3xl mx-auto">
          <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
            智慧租屋管理與<br />
            <span className="text-emerald-600">獨立電表分攤系統</span>
          </h1>
          <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
            專為房東與房客設計的全端解決方案。整合房源合約、獨立與公共用電試算、
            帳單產出與後五碼匯款對帳流程。
          </p>
        </div>

        {/* 系統特點卡片 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mt-12">
          {features.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={idx}
                className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="font-semibold text-slate-900 text-base mb-2">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>

        {/* 資料庫與專案架構狀態提示 */}
        <div className="mt-12 bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
          <div className="flex items-center space-x-3 mb-4">
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
              <Database className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                專案初始化狀態 (Project Architecture Ready)
              </h2>
              <p className="text-sm text-slate-500">
                PostgreSQL 16 建表腳本、後端 Express API 與前端 React 18 已就緒
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm mt-6">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-semibold text-slate-800 mb-1">1. 資料庫 (PostgreSQL 16)</div>
              <p className="text-xs text-slate-500">
                已生成 <code>db/schema.sql</code> 包含 7 張資料表、3 個約束索引與 UUID 主鍵。
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-semibold text-slate-800 mb-1">2. 後端 (Node 20 + Express)</div>
              <p className="text-xs text-slate-500">
                API 統一前綴 <code>/api/v1</code>、JWT 效期 2 小時、強制參數化查詢防護。
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-semibold text-slate-800 mb-1">3. 前端 (React 18 + Vite)</div>
              <p className="text-xs text-slate-500">
                Tailwind CSS 響應式佈局、Lucide 圖標庫與 Vite API 反向代理設定。
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
