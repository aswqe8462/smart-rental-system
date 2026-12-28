import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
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
  Bell,
  Clock,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import apiClient from '../../api/client';
import BrandLogo from '../common/BrandLogo';
import StatusBadge from '../common/StatusBadge';
import { formatCurrency, formatDate } from '../../utils/format';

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

const ROLE_WORKSPACE_LABEL = {
  ADMIN: '平台管理中心',
  LANDLORD: '房東資產工作台',
  TENANT: '房客生活入口',
};

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);

  const navItems = useMemo(() => NAV_BY_ROLE[user?.role] || [], [user?.role]);

  const activeNav = useMemo(() => {
    const exact = navItems.find((item) => item.to === location.pathname);
    if (exact) return exact;
    return (
      navItems.find((item) => !item.end && location.pathname.startsWith(item.to)) || navItems[0]
    );
  }, [navItems, location.pathname]);

  // 載入通知中心摘要（複用現有 /bills 或 /admin/stats API，不需修改後端）
  const fetchNotifications = useCallback(async () => {
    if (!user?.role) return;
    setNotifLoading(true);
    try {
      if (user.role === 'LANDLORD') {
        const res = await apiClient.get('/bills');
        const bills = res.data?.data?.bills || [];
        const list = [];
        bills
          .filter((b) => b.status === 'VERIFYING')
          .forEach((b) => {
            list.push({
              id: `ver-${b.bill_id}`,
              type: 'warning',
              title: `${b.property_name} ${b.room_number} 待核銷匯款`,
              detail: `${b.billing_month}・${b.tenant_name}・後五碼 ${b.account_last_five || '-'}（${formatCurrency(b.total_amount)}）`,
              to: '/landlord/bills?status=VERIFYING',
            });
          });
        bills
          .filter((b) => b.status === 'OVERDUE')
          .forEach((b) => {
            list.push({
              id: `ovd-${b.bill_id}`,
              type: 'danger',
              title: `${b.property_name} ${b.room_number} 帳單已逾期`,
              detail: `${b.billing_month}・截止日 ${formatDate(b.due_date)}・應繳 ${formatCurrency(b.total_amount)}`,
              to: '/landlord/bills?status=OVERDUE',
            });
          });
        setNotifications(list);
      } else if (user.role === 'TENANT') {
        const res = await apiClient.get('/bills');
        const bills = res.data?.data?.bills || [];
        const list = [];
        bills
          .filter((b) => b.reject_reason && b.status !== 'PAID')
          .forEach((b) => {
            list.push({
              id: `rej-${b.bill_id}`,
              type: 'warning',
              title: `${b.billing_month} 匯款回報被退回`,
              detail: b.reject_reason,
              to: '/tenant/bills',
            });
          });
        bills
          .filter((b) => b.status === 'OVERDUE')
          .forEach((b) => {
            list.push({
              id: `tovd-${b.bill_id}`,
              type: 'danger',
              title: `${b.billing_month} 帳單已逾期未繳`,
              detail: `應繳 ${formatCurrency(b.total_amount)}・截止日 ${formatDate(b.due_date)}`,
              to: '/tenant/bills',
            });
          });
        bills
          .filter((b) => b.status === 'UNPAID')
          .forEach((b) => {
            list.push({
              id: `tunp-${b.bill_id}`,
              type: 'info',
              title: `${b.billing_month} 本期帳單待繳費`,
              detail: `應繳 ${formatCurrency(b.total_amount)}・截止日 ${formatDate(b.due_date)}`,
              to: '/tenant/bills',
            });
          });
        setNotifications(list);
      } else if (user.role === 'ADMIN') {
        const res = await apiClient.get('/admin/stats');
        const b = res.data?.data?.bills || {};
        const list = [];
        if ((b.overdue_bills ?? 0) > 0) {
          list.push({
            id: 'admin-ovd',
            type: 'danger',
            title: `全站有 ${b.overdue_bills} 筆逾期帳單`,
            detail: '系統已依台灣時區即時同步標記為 OVERDUE',
            to: '/admin',
          });
        }
        if ((b.verifying_bills ?? 0) > 0) {
          list.push({
            id: 'admin-ver',
            type: 'warning',
            title: `全站有 ${b.verifying_bills} 筆帳單查核中`,
            detail: '房客已完成轉帳回報，等待各房東對帳核銷',
            to: '/admin',
          });
        }
        setNotifications(list);
      }
    } catch {
      // 通知查詢失敗不干擾主頁面運作
    } finally {
      setNotifLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications, location.pathname]);

  const urgentCount = notifications.filter((n) => n.type === 'danger' || n.type === 'warning').length;
  const verifyingBadgeCount =
    user?.role === 'LANDLORD'
      ? notifications.filter((n) => n.id.startsWith('ver-')).length
      : 0;

  const userInitial = (user?.full_name || '使').trim().slice(0, 1);

  const renderNavLinks = (onNavigate) => (
    <nav className="flex-1 px-3.5 py-5 space-y-1 overflow-y-auto">
      <p className="px-3 mb-2 text-xs text-pine-300/80">
        {ROLE_WORKSPACE_LABEL[user?.role] || '工作選單'}
      </p>
      {navItems.map((item) => {
        const Icon = item.icon;
        const showBadge = item.to === '/landlord/bills' && verifyingBadgeCount > 0;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all ${
                isActive
                  ? 'bg-white/14 text-white font-semibold shadow-sm ring-1 ring-white/10'
                  : 'text-pine-100/80 hover:bg-white/8 hover:text-white font-medium'
              }`
            }
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="w-4 h-4 shrink-0 opacity-90" />
              <span className="truncate">{item.label}</span>
            </span>
            {showBadge && (
              <span className="px-1.5 py-0.5 rounded-full bg-terracotta-500 text-white text-[11px] font-mono font-bold leading-none">
                {verifyingBadgeCount}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  const renderUserFooter = () => (
    <div className="p-4 border-t border-white/10 bg-pine-800/50">
      <div className="flex items-center gap-3 mb-3.5">
        <div className="w-9 h-9 rounded-full bg-terracotta-500/25 ring-1 ring-terracotta-400/40 text-terracotta-100 flex items-center justify-center text-sm font-bold shrink-0">
          {userInitial}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white truncate">
            {user?.full_name || '使用者'}
          </p>
          <p className="text-xs text-pine-200/75 truncate">{user?.email}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => logout(true)}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-white/15 bg-white/8 text-pine-50 text-xs font-semibold hover:bg-terracotta-500/90 hover:border-terracotta-400 hover:text-white transition-colors"
      >
        <LogOut className="w-3.5 h-3.5" />
        登出系統
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas flex">
      {/* 桌機版固定左側深松墨綠建築側邊欄 */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-pine-700 text-white z-30 border-r border-pine-800 no-print">
        <div className="h-18 px-5 py-4 flex items-center border-b border-white/10">
          <BrandLogo variant="dark" />
        </div>
        {renderNavLinks()}
        {renderUserFooter()}
      </aside>

      {/* 手機版抽屜側邊欄 */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex no-print"
          onClick={() => setMobileOpen(false)}
        >
          <div className="fixed inset-0 bg-pine-900/55 backdrop-blur-[2px]" />
          <aside
            className="relative w-72 max-w-[85vw] bg-pine-700 text-white h-full flex flex-col shadow-2xl z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 flex items-center justify-between border-b border-white/10">
              <BrandLogo variant="dark" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-pine-100 hover:bg-white/10"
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
        {/* 頂部功能導覽列（桌機＋手機共用，含頁首定位與通知中心鈴鐺） */}
        <header className="sticky top-0 z-30 h-16 bg-canvas/90 backdrop-blur-md border-b border-line px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-xl text-ink hover:bg-surface-sub"
              aria-label="開啟導覽選單"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-ink-muted min-w-0">
              <span className="hidden sm:inline font-medium">
                {ROLE_WORKSPACE_LABEL[user?.role]}
              </span>
              <span className="hidden sm:inline text-line-strong">/</span>
              <span className="font-bold text-ink truncate text-sm">
                {activeNav?.label || '工作台'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <StatusBadge status={user?.role} />

            {/* 通知中心鈴鐺按鈕 */}
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                fetchNotifications();
              }}
              className="relative inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-line bg-surface hover:border-pine-300 text-ink text-xs font-semibold shadow-card transition-colors"
              aria-label="開啟通知中心"
            >
              <Bell className="w-4 h-4 text-pine-700" />
              <span className="hidden sm:inline">通知中心</span>
              {notifications.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono font-bold leading-none ${
                    urgentCount > 0
                      ? 'bg-terracotta-500 text-white'
                      : 'bg-pine-100 text-pine-800'
                  }`}
                >
                  {notifications.length}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* 右側通知中心抽屜 */}
      {notifOpen && (
        <div
          className="fixed inset-0 z-[65] flex justify-end no-print"
          onClick={() => setNotifOpen(false)}
        >
          <div className="fixed inset-0 bg-ink/35 backdrop-blur-[1px]" />
          <div
            className="relative w-full max-w-md bg-surface h-full shadow-panel border-l border-line flex flex-col z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-line bg-surface-sub flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">待辦與系統通知</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  即時同步逾期帳單與待核銷項目
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-line/50"
                aria-label="關閉通知抽屜"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {notifLoading && notifications.length === 0 ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-20 rounded-xl bg-surface-sub" />
                  <div className="h-20 rounded-xl bg-surface-sub" />
                </div>
              ) : notifications.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-status-paidBg text-status-paidText flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-ink">目前一切就緒，無待處理事項</p>
                  <p className="text-xs text-ink-muted">
                    所有帳單核銷與繳費狀態皆已妥善處理。
                  </p>
                </div>
              ) : (
                notifications.map((n) => {
                  const isDanger = n.type === 'danger';
                  const isWarn = n.type === 'warning';
                  return (
                    <Link
                      key={n.id}
                      to={n.to}
                      onClick={() => setNotifOpen(false)}
                      className={`block p-4 rounded-xl border transition-all hover:shadow-card ${
                        isDanger
                          ? 'bg-status-dangerBg/60 border-status-dangerBorder'
                          : isWarn
                            ? 'bg-status-warnBg/70 border-status-warnBorder'
                            : 'bg-surface-sub border-line'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            isDanger
                              ? 'bg-status-dangerBg text-status-dangerText'
                              : isWarn
                                ? 'bg-status-warnBg text-status-warnText'
                                : 'bg-pine-50 text-pine-700'
                          }`}
                        >
                          {isDanger ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : (
                            <Clock className="w-4 h-4" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-ink">{n.title}</p>
                          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                            {n.detail}
                          </p>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-pine-700 mt-2">
                            立即處理 <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
