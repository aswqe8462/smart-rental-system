import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  DoorOpen,
  FileSignature,
  Receipt,
  AlertTriangle,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { formatCurrency } from '../../utils/format';

export default function AdminDashboardPage() {
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/admin/stats');
      setStats(res.data.data);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入平台統計資料'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (loading) {
    return <LoadingSpinner text="載入全站統計數據中..." />;
  }

  const u = stats?.users || {};
  const r = stats?.rooms || {};
  const c = stats?.contracts || {};
  const b = stats?.bills || {};

  const cards = [
    {
      title: '全站使用者總數',
      value: u.total_users ?? 0,
      unit: '人',
      icon: Users,
      iconBg: 'bg-indigo-50 text-indigo-600',
      details: [
        { label: '房東', value: u.landlords ?? 0 },
        { label: '房客', value: u.tenants ?? 0 },
        { label: '已停權', value: u.inactive_users ?? 0, highlight: (u.inactive_users ?? 0) > 0 },
      ],
    },
    {
      title: '登錄房間總數',
      value: r.total_rooms ?? 0,
      unit: '間',
      icon: DoorOpen,
      iconBg: 'bg-sky-50 text-sky-600',
      details: [
        { label: '出租中', value: r.occupied_rooms ?? 0 },
        { label: '空房', value: r.vacant_rooms ?? 0 },
        { label: '維修中', value: r.maintenance_rooms ?? 0 },
      ],
    },
    {
      title: '租賃合約總數',
      value: c.total_contracts ?? 0,
      unit: '份',
      icon: FileSignature,
      iconBg: 'bg-emerald-50 text-emerald-600',
      details: [
        { label: '有效中', value: c.active_contracts ?? 0 },
        { label: '已解約', value: c.terminated_contracts ?? 0 },
        { label: '已到期', value: c.expired_contracts ?? 0 },
      ],
    },
    {
      title: '月結帳單總數',
      value: b.total_bills ?? 0,
      unit: '筆',
      icon: Receipt,
      iconBg: 'bg-amber-50 text-amber-600',
      details: [
        { label: '已繳費', value: b.paid_bills ?? 0 },
        { label: '查核中', value: b.verifying_bills ?? 0 },
        { label: '已逾期', value: b.overdue_bills ?? 0, highlight: (b.overdue_bills ?? 0) > 0 },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">全站統計儀表板</h1>
          <p className="text-sm text-slate-500 mt-1">
            即時檢視全平台帳號、房況、合約與帳單核銷概況（逾期狀態依台灣時區即時同步）
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchStats}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <Link
            to="/admin/users"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow-sm"
          >
            管理使用者帳號
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* 逾期帳單提醒橫幅 */}
      {(b.overdue_bills ?? 0) > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
          <p className="text-sm text-rose-800">
            目前全站共有{' '}
            <span className="font-bold tabular-nums">{b.overdue_bills}</span> 筆逾期未繳帳單（OVERDUE），另有{' '}
            <span className="font-bold tabular-nums">{b.verifying_bills ?? 0}</span> 筆待房東核銷（VERIFYING）。
          </p>
        </div>
      )}

      {/* 核心統計卡片 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-500">{card.title}</p>
                  <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums">
                    {card.value}
                    <span className="text-sm font-medium text-slate-400 ml-1">{card.unit}</span>
                  </p>
                </div>
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs">
                {card.details.map((d) => (
                  <div key={d.label}>
                    <span className="text-slate-400 block">{d.label}</span>
                    <span
                      className={`font-bold tabular-nums text-sm ${
                        d.highlight ? 'text-rose-600' : 'text-slate-700'
                      }`}
                    >
                      {d.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* 全站帳務總額概覽 */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-4">全站帳務金額與狀態分佈</h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div className="md:col-span-2 p-4 rounded-xl bg-indigo-50/70 border border-indigo-100">
            <p className="text-xs font-medium text-indigo-700">累計月結帳單總金額</p>
            <p className="mt-1.5 text-2xl font-extrabold text-indigo-900 tabular-nums">
              {formatCurrency(b.total_revenue)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-orange-50/70 border border-orange-100">
            <p className="text-xs font-medium text-orange-700">待繳費 (UNPAID)</p>
            <p className="mt-1.5 text-2xl font-bold text-orange-900 tabular-nums">
              {b.unpaid_bills ?? 0}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-100">
            <p className="text-xs font-medium text-amber-700">查核中 (VERIFYING)</p>
            <p className="mt-1.5 text-2xl font-bold text-amber-900 tabular-nums">
              {b.verifying_bills ?? 0}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
            <p className="text-xs font-medium text-emerald-700">已核銷 (PAID)</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-900 tabular-nums">
              {b.paid_bills ?? 0}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
