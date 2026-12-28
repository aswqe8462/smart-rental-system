import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DoorOpen,
  Clock,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Receipt,
  Gauge,
  Plus,
  CheckCircle2,
  Camera,
  Wallet,
  Building2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import apiClient, { getErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { DashboardSkeleton } from '../../components/common/SkeletonLoader';
import StatusBadge from '../../components/common/StatusBadge';
import { formatCurrency, formatDate, getCurrentBillingMonth } from '../../utils/format';
import {
  buildMonthlyRevenueSeries,
  buildBillStatusBreakdown,
  buildSettlementProgress,
} from '../../utils/analytics';

function RevenueTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((sum, item) => sum + Number(item.value || 0), 0);
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5 shadow-panel text-xs space-y-1.5">
      <p className="font-bold text-ink border-b border-line pb-1">{label} 帳務結構</p>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-ink-muted">
            <span
              className="w-2 h-2 rounded-sm inline-block"
              style={{ backgroundColor: entry.color }}
            />
            {entry.name}
          </span>
          <span className="font-mono font-semibold text-ink tabular-nums">
            {formatCurrency(entry.value)}
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-line font-bold text-pine-700">
        <span>當月合計</span>
        <span className="font-mono tabular-nums">{formatCurrency(total)}</span>
      </div>
    </div>
  );
}

export default function LandlordDashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    rooms: [],
    contracts: [],
    bills: [],
    sharedMeters: [],
    readings: [],
  });

  const currentMonth = getCurrentBillingMonth();

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [roomsRes, contractsRes, billsRes, smRes, readingsRes] = await Promise.all([
        apiClient.get('/rooms'),
        apiClient.get('/contracts'),
        apiClient.get('/bills'),
        apiClient.get('/shared-meters'),
        apiClient.get('/meter-readings'),
      ]);
      setData({
        rooms: roomsRes.data?.data?.rooms || [],
        contracts: contractsRes.data?.data?.contracts || [],
        bills: billsRes.data?.data?.bills || [],
        sharedMeters: smRes.data?.data?.shared_meters || [],
        readings: readingsRes.data?.data?.readings || [],
      });
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入房東總覽資料'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const { rooms, contracts, bills, sharedMeters, readings } = data;

  const revenueSeries = useMemo(() => buildMonthlyRevenueSeries(bills, 6), [bills]);
  const statusBreakdown = useMemo(() => buildBillStatusBreakdown(bills), [bills]);
  const progress = useMemo(
    () => buildSettlementProgress(contracts, readings, bills, currentMonth),
    [contracts, readings, bills, currentMonth]
  );

  if (loading) {
    return <DashboardSkeleton />;
  }

  const occupiedRooms = rooms.filter((r) => r.status === 'OCCUPIED');
  const vacantRooms = rooms.filter((r) => r.status === 'VACANT');
  const activeContracts = contracts.filter((c) => c.status === 'ACTIVE');
  const activeContractByRoom = new Map(activeContracts.map((c) => [c.room_id, c]));
  const verifyingBills = bills.filter((b) => b.status === 'VERIFYING');
  const overdueBills = bills.filter((b) => b.status === 'OVERDUE');
  const unpaidBills = bills.filter((b) => b.status === 'UNPAID');
  const occupancyRate = rooms.length > 0 ? Math.round((occupiedRooms.length / rooms.length) * 100) : 0;

  const latestBillByRoom = new Map();
  for (const b of bills) {
    if (!latestBillByRoom.has(b.room_id)) {
      latestBillByRoom.set(b.room_id, b);
    }
  }

  const kpis = [
    {
      title: '累計帳單總金額',
      value: formatCurrency(statusBreakdown.totalAmount),
      sub: `已實收 ${formatCurrency(statusBreakdown.paidAmount)}`,
      tag: `收款率 ${statusBreakdown.collectionRate}%`,
      tagClass: 'bg-status-paidBg text-status-paidText',
      icon: Wallet,
      to: '/landlord/bills',
    },
    {
      title: '房源出租率',
      value: `${occupancyRate}%`,
      sub: `出租 ${occupiedRooms.length} 間・空房 ${vacantRooms.length} 間・公電 ${sharedMeters.length} 組`,
      tag: `${occupiedRooms.length} / ${rooms.length} 房`,
      tagClass: 'bg-pine-50 text-pine-700',
      icon: DoorOpen,
      to: '/landlord/rooms',
    },
    {
      title: '待核銷匯款',
      value: `${verifyingBills.length} 筆`,
      sub:
        verifyingBills.length > 0
          ? `最新：${verifyingBills[0].room_number} 房後五碼 ${verifyingBills[0].account_last_five || '-'}`
          : '目前無待審核匯款',
      tag: verifyingBills.length > 0 ? '待確認' : '已清零',
      tagClass:
        verifyingBills.length > 0
          ? 'bg-status-warnBg text-status-warnText'
          : 'bg-status-paidBg text-status-paidText',
      icon: Clock,
      to: '/landlord/bills?status=VERIFYING',
    },
    {
      title: '逾期未繳帳單',
      value: `${overdueBills.length} 筆`,
      sub: `另有待繳費 ${unpaidBills.length} 筆`,
      tag: overdueBills.length > 0 ? '需追蹤' : '無逾期',
      tagClass:
        overdueBills.length > 0
          ? 'bg-status-dangerBg text-status-dangerText'
          : 'bg-surface-sub text-ink-muted',
      icon: AlertTriangle,
      to: '/landlord/bills?status=OVERDUE',
    },
  ];

  const displayName = (user?.full_name || '房東').replace(/（.*?）/g, '');

  return (
    <div className="space-y-6">
      {/* 頁首問候與主操作 */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            您好，{displayName}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {currentMonth} 月結週期，即時掌握房源出租率、公電分攤進度與收款動態
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={fetchDashboard} className="arch-btn-secondary">
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <Link to="/landlord/bills" className="arch-btn-primary">
            <Receipt className="w-4 h-4" />
            月結出帳與核銷
          </Link>
        </div>
      </div>

      {/* 本月結算作業三階段進度牆 */}
      <section className="arch-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-terracotta-500" />
            <h2 className="text-sm font-bold text-ink">{currentMonth} 月結作業進度牆</h2>
          </div>
          <span className="text-xs text-ink-muted font-mono tabular-nums">
            有效出租合約共 {progress.totalActive} 份
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <Link
            to="/landlord/meter-readings"
            className="group p-4 rounded-xl bg-surface-sub border border-line hover:border-pine-300 transition-all flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-pine-50 text-pine-700 flex items-center justify-center shrink-0">
                <Camera className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-ink-muted font-medium">步驟 1・獨立電表抄表</p>
                <p className="text-sm font-bold text-ink mt-0.5 font-mono tabular-nums">
                  {progress.meteredCount} / {progress.totalActive} 間已抄表
                </p>
              </div>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${
                progress.totalActive > 0 && progress.meteredCount >= progress.totalActive
                  ? 'bg-status-paidBg text-status-paidText'
                  : 'bg-status-warnBg text-status-warnText'
              }`}
            >
              {progress.totalActive > 0 && progress.meteredCount >= progress.totalActive
                ? '已完成'
                : '前往代抄'}
            </span>
          </Link>

          <Link
            to="/landlord/bills"
            className="group p-4 rounded-xl bg-surface-sub border border-line hover:border-pine-300 transition-all flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-terracotta-50 text-terracotta-600 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-ink-muted font-medium">步驟 2・公電分攤與出帳</p>
                <p className="text-sm font-bold text-ink mt-0.5 font-mono tabular-nums">
                  {progress.billedCount} / {progress.totalActive} 筆已開單
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-pine-50 text-pine-700 shrink-0">
              {progress.billedCount >= progress.totalActive && progress.totalActive > 0
                ? '已全出'
                : '產生帳單'}
            </span>
          </Link>

          <Link
            to="/landlord/bills?status=VERIFYING"
            className="group p-4 rounded-xl bg-surface-sub border border-line hover:border-pine-300 transition-all flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-status-paidBg text-status-paidText flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-ink-muted font-medium">步驟 3・對帳核銷收款</p>
                <p className="text-sm font-bold text-ink mt-0.5 font-mono tabular-nums">
                  {progress.verifyingCount} 筆待審・{progress.overdueCount} 筆逾期
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-ink-subtle group-hover:text-pine-700 group-hover:translate-x-0.5 transition-all shrink-0" />
          </Link>
        </div>
      </section>

      {/* KPI 四格 */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.title}
              to={item.to}
              className="arch-card-hover p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-muted">{item.title}</span>
                <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${item.tagClass}`}>
                  {item.tag}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xl sm:text-[26px] font-extrabold text-ink font-mono tabular-nums tracking-tight">
                  {item.value}
                </p>
                <Icon className="w-4 h-4 text-ink-subtle shrink-0" />
              </div>
              <p className="pt-3 border-t border-line text-xs text-ink-muted truncate">
                {item.sub}
              </p>
            </Link>
          );
        })}
      </section>

      {/* Recharts 雙圖表列：月度營收結構堆疊圖 + 收款狀態環形圖 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 堆疊長條圖 */}
        <div className="lg:col-span-7 arch-card p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-ink">近月帳務營收結構趨勢</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                拆解基本租金、獨立電費與公電水費（單位：新台幣）
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-pine-700" />
                基本租金
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-terracotta-500" />
                獨立電費
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-ochre-500" />
                公電與水費
              </span>
            </div>
          </div>

          {revenueSeries.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-sm text-ink-muted bg-surface-sub rounded-xl">
              尚無歷史月結帳單資料，產生第一筆帳單後即自動繪製趨勢圖
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={revenueSeries}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  barCategoryGap="28%"
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD5" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#6B6A65', fontSize: 12 }}
                    axisLine={{ stroke: '#E5DFD5' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#6B6A65', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)}
                    width={44}
                  />
                  <Tooltip content={<RevenueTooltip />} cursor={{ fill: 'rgba(22, 58, 50, 0.04)' }} />
                  <Bar dataKey="rent" name="基本租金" stackId="a" fill="#163A32" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="indElec" name="獨立電費" stackId="a" fill="#C86D3B" />
                  <Bar
                    dataKey="sharedAndWater"
                    name="公電與水費"
                    stackId="a"
                    fill="#D9A05B"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 收款完成率環形圖 */}
        <div className="lg:col-span-5 arch-card p-5 sm:p-6 flex flex-col justify-between">
          <div className="mb-3">
            <h2 className="text-base font-bold text-ink">帳單收款狀態分佈</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              即時檢視各狀態筆數與應收金額佔比
            </p>
          </div>

          {statusBreakdown.nonEmpty.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-sm text-ink-muted bg-surface-sub rounded-xl">
              目前尚無帳單紀錄
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4 my-auto">
              <div className="relative w-44 h-44 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusBreakdown.nonEmpty}
                      dataKey="amount"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={76}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {statusBreakdown.nonEmpty.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatCurrency(val)}
                      contentStyle={{
                        borderRadius: '12px',
                        borderColor: '#E5DFD5',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[11px] text-ink-muted">收款率</span>
                  <span className="text-2xl font-extrabold font-mono text-pine-700 tabular-nums">
                    {statusBreakdown.collectionRate}%
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {statusBreakdown.items.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-xl bg-surface-sub"
                  >
                    <span className="flex items-center gap-2 font-medium text-ink">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                      <span className="text-ink-subtle font-mono">({item.count})</span>
                    </span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 下半雙欄：視覺化即時房態看板 + 待核銷匯款審核清單 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 房態即時卡片牆 */}
        <div className="lg:col-span-7 arch-card overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-pine-700" />
              <h2 className="text-base font-bold text-ink">即時房態與抄表總覽</h2>
            </div>
            <Link
              to="/landlord/rooms"
              className="text-xs font-semibold text-pine-700 hover:text-terracotta-600 transition-colors"
            >
              管理全部房間
            </Link>
          </div>

          {rooms.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-ink-muted">尚未建立房間，請先建立公用電表與出租房源。</p>
              <div className="flex items-center justify-center gap-2">
                <Link to="/landlord/shared-meters" className="arch-btn-secondary py-2 text-xs">
                  <Gauge className="w-3.5 h-3.5" />
                  管理公電表
                </Link>
                <Link to="/landlord/rooms" className="arch-btn-primary py-2 text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  新增房間
                </Link>
              </div>
            </div>
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {rooms.slice(0, 6).map((r) => {
                const activeC = activeContractByRoom.get(r.room_id);
                const hasMeterThisMonth = progress.meteredRoomIds.has(r.room_id);
                const latestBill = latestBillByRoom.get(r.room_id);

                return (
                  <div
                    key={r.room_id}
                    className="p-4 rounded-xl bg-surface-sub/80 border border-line hover:border-pine-300 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-pine-700 text-canvas font-mono font-bold text-xs tracking-wide whitespace-nowrap shrink-0">
                          {r.room_number} 號房
                        </span>
                        <StatusBadge status={r.status} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-ink truncate">{r.property_name}</p>
                        <p className="text-xs text-ink-muted truncate mt-0.5">
                          {activeC ? `承租房客：${activeC.tenant_name}` : '目前空房可簽約'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-line text-xs">
                      {activeC ? (
                        <>
                          <span
                            className={`font-semibold whitespace-nowrap ${
                              hasMeterThisMonth ? 'text-status-paidText' : 'text-terracotta-600'
                            }`}
                          >
                            {hasMeterThisMonth ? '✓ 本月已抄表' : '• 本月待抄表'}
                          </span>
                          {latestBill ? (
                            <StatusBadge status={latestBill.status} />
                          ) : (
                            <Link
                              to="/landlord/bills"
                              className="font-semibold text-pine-700 hover:underline whitespace-nowrap"
                            >
                              前往出帳
                            </Link>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="font-mono text-ink-muted tabular-nums whitespace-nowrap">
                            月租 {formatCurrency(r.base_rent)}
                          </span>
                          <Link
                            to="/landlord/contracts"
                            className="font-semibold text-pine-700 hover:text-terracotta-600 whitespace-nowrap"
                          >
                            建立租約
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 待核銷匯款與逾期待辦清單 */}
        <div className="lg:col-span-5 arch-card overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">待核銷與逾期提醒</h2>
            <Link
              to="/landlord/bills"
              className="text-xs font-semibold text-pine-700 hover:text-terracotta-600 transition-colors"
            >
              檢視全部帳單
            </Link>
          </div>

          {verifyingBills.length === 0 && overdueBills.length === 0 ? (
            <div className="p-10 text-center my-auto space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-status-paidBg text-status-paidText flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-ink">所有帳務均已妥善核銷</p>
              <p className="text-xs text-ink-muted">目前沒有待審核或逾期未繳帳單</p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {verifyingBills.slice(0, 4).map((b) => (
                <div
                  key={b.bill_id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-sub/60 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-ink">
                        {b.property_name} {b.room_number}
                      </span>
                      <StatusBadge status="VERIFYING" />
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      {b.billing_month}・{b.tenant_name}・末五碼{' '}
                      <span className="font-mono font-bold text-status-warnText">
                        {b.account_last_five || '-'}
                      </span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-sm text-ink tabular-nums">
                      {formatCurrency(b.total_amount)}
                    </p>
                    <Link
                      to="/landlord/bills?status=VERIFYING"
                      className="text-xs font-semibold text-pine-700 hover:text-terracotta-600"
                    >
                      立即核銷
                    </Link>
                  </div>
                </div>
              ))}

              {overdueBills.slice(0, 3).map((b) => (
                <div
                  key={b.bill_id}
                  className="px-5 py-3.5 bg-status-dangerBg/35 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-ink">
                        {b.property_name} {b.room_number}
                      </span>
                      <StatusBadge status="OVERDUE" />
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      {b.billing_month}・{b.tenant_name}・截止 {formatDate(b.due_date)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-sm text-status-dangerText tabular-nums">
                      {formatCurrency(b.total_amount)}
                    </p>
                    <Link
                      to="/landlord/bills?status=OVERDUE"
                      className="text-xs font-semibold text-status-dangerText hover:underline"
                    >
                      檢視逾期
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
