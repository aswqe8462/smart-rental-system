import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Building2,
  LayoutDashboard,
  Users,
  Gauge,
  DoorOpen,
  FileSignature,
  Camera,
  Receipt,
  LogOut,
  Menu,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import StatusBadge from '../common/StatusBadge';

const NAV_BY_ROLE = {
  ADMIN: [
    { to: '/admin', label: '全站統計儀表板', icon: LayoutDashboard, end: true },
    { to: '/admin/users', label: '使用者帳號管理', icon: Users },
  ],
  LANDLORD: [
    { to: '/landlord', label: '房東總覽', icon: LayoutDashboard, end: true },
    { to: '/landlord/shared-meters', label: '公用電表管理', icon: Gauge },
    { to: '/landlord/rooms', label: '房間與公電分攤', icon: DoorOpen },
    { to: '/landlord/contracts', label: '租賃合約管理', icon: FileSignature },
    { to: '/landlord/meter-readings', label: '抄表紀錄與代抄', icon: Camera },
    { to: '/landlord/bills', label: '月結帳單與核銷', icon: Receipt },
  ],
  TENANT: [
    { to: '/tenant', label: '我的租屋總覽', icon: LayoutDashboard, end: true },
    { to: '/tenant/meter-readings', label: '每月電表抄表', icon: Zap },
    { to: '/tenant/bills', label: '我的帳單與繳費', icon: Receipt },
  ],
};

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = NAV_BY_ROLE[user?.role] || [];

  const renderNavLinks = (onNavigate) => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  const renderUserFooter = () => (
    <div className="p-4 border-t border-slate-200 bg-slate-50/70">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">
            {user?.full_name || '使用者'}
          </p>
          <p className="text-xs text-slate-500 truncate">{user?.email}</p>
        </div>
        <StatusBadge status={user?.role} />
      </div>
      <button
        type="button"
        onClick={() => logout(true)}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        登出系統
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* 桌機版固定左側邊欄 */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">智慧租屋管理</p>
            <p className="text-[11px] text-slate-500 truncate">獨立電表與公電分攤</p>
          </div>
        </div>
        {renderNavLinks()}
        {renderUserFooter()}
      </aside>

      {/* 手機版抽屜側邊欄 */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          onClick={() => setMobileOpen(false)}
        >
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]" />
          <aside
            className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <span className="text-sm font-bold text-slate-900">智慧租屋管理</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="關閉選單"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileOpen(false))}
            {renderUserFooter()}
          </aside>
        </div>
      )}

      {/* 主內容區 */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* 手機版頂部導覽列 */}
        <header className="lg:hidden sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="開啟導覽選單"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-bold text-sm text-slate-900">智慧租屋管理</span>
          </div>
          <StatusBadge status={user?.role} />
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
