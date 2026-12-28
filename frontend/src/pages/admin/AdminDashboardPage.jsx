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
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { DashboardSkeleton } from '../../components/common/SkeletonLoader';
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
    return <DashboardSkeleton />;
  }

  const u = stats?.users || {};
  const r = stats?.rooms || {};
  const c = stats?.contracts || {};
  const b = stats?.bills || {};

  const occupancyRate =
    (r.total_rooms ?? 0) > 0
      ? Math.round(((r.occupied_rooms ?? 0) / r.total_rooms) * 100)
      : 0;

  const roomPieData = [
    { name: '出租中', value: r.occupied_rooms ?? 0, color: '#163A32' },
    { name: '空房', value: r.vacant_rooms ?? 0, color: '#D9A05B' },
    { name: '維修中', value: r.maintenance_rooms ?? 0, color: '#939089' },
  ].filter((item) => item.value > 0);

  const billBarData = [
    { name: '已核銷', count: b.paid_bills ?? 0, fill: '#163A32' },
    { name: '查核中', count: b.verifying_bills ?? 0, fill: '#D9A05B' },
    { name: '待繳費', count: b.unpaid_bills ?? 0, fill: '#4F8473' },
    { name: '已逾期', count: b.overdue_bills ?? 0, fill: '#C86D3B' },
  ];

  const cards = [
    {
      title: '全站使用者總數',
      value: u.total_users ?? 0,
      unit: '人',
      icon: Users,
      iconBg: 'bg-pine-50 text-pine-700',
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
      iconBg: 'bg-status-infoBg text-status-infoText',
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
      iconBg: 'bg-status-paidBg text-status-paidText',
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
      iconBg: 'bg-terracotta-50 text-terracotta-600',
      details: [
        { label: '已繳費', value: b.paid_bills ?? 0 },
        { label: '查核中', value: b.verifying_bills ?? 0 },
        { label: '已逾期', value: b.overdue_bills ?? 0, highlight: (b.overdue_bills ?? 0) > 0 },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            全站營運統計儀表板
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            即時監控平台使用者結構、房源出租率與月結帳務健康度
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={fetchStats} className="arch-btn-secondary">
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <Link to="/admin/users" className="arch-btn-primary">
            管理使用者帳號
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* 逾期帳單提醒橫幅 */}
      {(b.overdue_bills ?? 0) > 0 && (
        <div className="p-4 rounded-2xl bg-status-dangerBg border border-status-dangerBorder flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-status-dangerText shrink-0" />
          <p className="text-sm text-ink">
            目前全站共有{' '}
            <span className="font-mono font-bold text-status-dangerText">{b.overdue_bills}</span>{' '}
            筆逾期未繳帳單，另有{' '}
            <span className="font-mono font-bold text-status-warnText">
              {b.verifying_bills ?? 0}
            </span>{' '}
            筆等待房東核銷。
          </p>
        </div>
      )}

      {/* 核心統計卡片 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="arch-card p-5 flex flex-col justify-between">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-ink-muted">{card.title}</p>
                  <p className="mt-2 text-3xl font-extrabold font-mono text-ink tabular-nums">
                    {card.value}
                    <span className="text-sm font-sans font-medium text-ink-subtle ml-1.5">
                      {card.unit}
                    </span>
                  </p>
                </div>
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-4 pt-3.5 border-t border-line grid grid-cols-3 gap-2 text-xs">
                {card.details.map((d) => (
                  <div key={d.label}>
                    <span className="text-ink-subtle block">{d.label}</span>
                    <span
                      className={`font-mono font-bold tabular-nums text-sm ${
                        d.highlight ? 'text-status-dangerText' : 'text-ink'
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

      {/* Recharts 雙視覺化分析區 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 全站房況分佈環形圖 */}
        <div className="lg:col-span-5 arch-card p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-ink">全站房源狀態分佈</h2>
            <p className="text-xs text-ink-muted mt-0.5">即時統計出租中、空房與維修整備間數</p>
          </div>

          {roomPieData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-ink-muted bg-surface-sub rounded-xl mt-4">
              尚無房源資料
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4 mt-4">
              <div className="relative w-44 h-44 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={roomPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={76}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {roomPieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => `${val} 間`}
                      contentStyle={{
                        borderRadius: '12px',
                        borderColor: '#E5DFD5',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[11px] text-ink-muted">整體出租率</span>
                  <span className="text-2xl font-extrabold font-mono text-pine-700 tabular-nums">
                    {occupancyRate}%
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {roomPieData.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-surface-sub text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium text-ink">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {item.value} 間
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 全站帳單核銷狀態長條圖 + 累計總帳務 */}
        <div className="lg:col-span-7 arch-card p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">全站帳務金額與核銷分佈</h2>
              <p className="text-xs text-ink-muted mt-0.5">各狀態帳單筆數與累計月結總額</p>
            </div>
            <div className="px-4 py-2.5 rounded-xl bg-pine-700 text-white text-right">
              <p className="text-[11px] text-pine-200">累計月結帳單總金額</p>
              <p className="text-lg font-extrabold font-mono tabular-nums">
                {formatCurrency(b.total_revenue)}
              </p>
            </div>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={billBarData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD5" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#6B6A65', fontSize: 12 }}
                  axisLine={{ stroke: '#E5DFD5' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#6B6A65', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val) => [`${val} 筆`, '帳單數量']}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#E5DFD5',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[8, 8, 0, 0]} barSize={44}>
                  {billBarData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
