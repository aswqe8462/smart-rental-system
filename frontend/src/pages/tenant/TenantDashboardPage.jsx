import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Home,
  Zap,
  Receipt,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Calendar,
  Phone,
  Clock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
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
import EmptyState from '../../components/common/EmptyState';
import StatusBadge from '../../components/common/StatusBadge';
import {
  formatCurrency,
  formatDate,
  formatKwh,
  formatRate,
} from '../../utils/format';
import {
  buildTenantElectricityTrend,
  buildBillCostPie,
} from '../../utils/analytics';

function ElecTrendTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5 shadow-panel text-xs space-y-1">
      <p className="font-bold text-ink border-b border-line pb-1">{label} 用電紀錄</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-ink-muted">獨立用電度數</span>
        <span className="font-mono font-bold text-pine-700">{formatKwh(row?.kwh)} 度</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-ink-muted">獨立電費</span>
        <span className="font-mono font-semibold text-ink">{formatCurrency(row?.indElec)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-ink-muted">公電分攤</span>
        <span className="font-mono font-semibold text-terracotta-600">
          {formatCurrency(row?.sharedElec)}
        </span>
      </div>
    </div>
  );
}

export default function TenantDashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    contracts: [],
    bills: [],
    readings: [],
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, bRes, rRes] = await Promise.all([
        apiClient.get('/contracts'),
        apiClient.get('/bills'),
        apiClient.get('/meter-readings'),
      ]);
      setData({
        contracts: cRes.data?.data?.contracts || [],
        bills: bRes.data?.data?.bills || [],
        readings: rRes.data?.data?.readings || [],
      });
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入租屋總覽資料'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const { contracts, bills, readings } = data;
  const electricityTrend = useMemo(() => buildTenantElectricityTrend(bills), [bills]);
  const latestBill = bills[0] || null;
  const costPie = useMemo(() => buildBillCostPie(latestBill), [latestBill]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  const activeContract = contracts.find((c) => c.status === 'ACTIVE') || null;
  const overdueBills = bills.filter((b) => b.status === 'OVERDUE');
  const unpaidBills = bills.filter((b) => b.status === 'UNPAID');
  const verifyingBills = bills.filter((b) => b.status === 'VERIFYING');
  const rejectedBills = bills.filter((b) => b.reject_reason && b.status !== 'PAID');

  const latestReading = activeContract
    ? [...readings]
        .filter((r) => r.room_id === activeContract.room_id)
        .sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime())[0]
    : null;

  const displayName = (user?.full_name || '房客').replace(/（.*?）/g, '');

  return (
    <div className="space-y-6">
      {/* 頁首 */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            您好，{displayName}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            檢視您的承租房間費率、歷月用電曲線與透明帳單明細
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={fetchAll} className="arch-btn-secondary">
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          {activeContract && (
            <Link to="/tenant/meter-readings" className="arch-btn-primary">
              <Zap className="w-4 h-4" />
              上傳本月電表讀數
            </Link>
          )}
        </div>
      </div>

      {/* 逾期或退回高優先提醒 */}
      {(overdueBills.length > 0 || rejectedBills.length > 0) && (
        <div className="space-y-3">
          {overdueBills.length > 0 && (
            <div className="p-4 rounded-2xl bg-status-dangerBg border border-status-dangerBorder flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-status-dangerText shrink-0 mt-0.5" />
                <p className="text-sm text-ink">
                  您有{' '}
                  <span className="font-mono font-bold text-status-dangerText">
                    {overdueBills.length}
                  </span>{' '}
                  筆帳單已超過繳費截止日，請儘速轉帳並線上回報帳號後五碼。
                </p>
              </div>
              <Link
                to="/tenant/bills"
                className="inline-flex items-center gap-1 text-sm font-bold text-status-dangerText hover:underline shrink-0"
              >
                前往繳費回報 <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {rejectedBills.map((rb) => (
            <div
              key={rb.bill_id}
              className="p-4 rounded-2xl bg-status-warnBg border border-status-warnBorder flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-status-warnText shrink-0 mt-0.5" />
                <div className="text-sm text-ink">
                  <p className="font-bold">
                    {rb.billing_month} 帳單繳費回報已被房東退回，請重新核對後提交：
                  </p>
                  <p className="text-ink-muted mt-0.5">退回原因：{rb.reject_reason}</p>
                </div>
              </div>
              <Link
                to="/tenant/bills"
                className="inline-flex items-center gap-1 text-sm font-bold text-status-warnText hover:underline shrink-0"
              >
                重新回報 <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* 目前承租房間深松墨綠建築卡片 */}
      {!activeContract ? (
        <EmptyState
          icon={Home}
          title="目前尚未綁定有效租賃合約"
          description="請將您註冊時使用的電子信箱提供給房東，待房東於系統建立租賃合約後，即可檢視房間費率並進行每月電表抄表。"
        />
      ) : (
        <div className="arch-card overflow-hidden">
          <div className="px-6 py-6 bg-gradient-to-r from-pine-700 via-pine-800 to-pine-900 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 relative overflow-hidden">
            <div
              className="pointer-events-none absolute -right-14 -top-14 w-56 h-56 rounded-full opacity-20 blur-2xl"
              style={{ background: '#C86D3B' }}
            />
            <div className="relative z-10">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/14 text-pine-100 ring-1 ring-white/15">
                  承租中合約
                </span>
                <span className="text-xs text-pine-200 font-mono tabular-nums inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatDate(activeContract.start_date)} ～ {formatDate(activeContract.end_date)}
                </span>
              </div>
              <h2 className="mt-2.5 font-display text-2xl sm:text-3xl font-bold tracking-tight">
                {activeContract.property_name}・{activeContract.room_number} 號房
              </h2>
            </div>

            <div className="relative z-10 sm:text-right text-pine-200 text-xs space-y-1">
              <p className="font-semibold text-white text-sm">
                房東：{activeContract.landlord_name}
              </p>
              <p className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Phone className="w-3.5 h-3.5 text-terracotta-400" />
                {activeContract.landlord_phone}
              </p>
            </div>
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="p-3.5 rounded-xl bg-surface-sub border border-line">
              <span className="text-xs text-ink-muted block">每月基本租金</span>
              <span className="mt-1 block text-lg font-extrabold font-mono text-ink tabular-nums">
                {formatCurrency(activeContract.base_rent)}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-surface-sub border border-line">
              <span className="text-xs text-ink-muted block">獨立電費單價</span>
              <span className="mt-1 block text-lg font-extrabold font-mono text-ink tabular-nums">
                {formatRate(activeContract.electricity_rate)}{' '}
                <span className="text-xs font-sans font-medium text-ink-muted">元/度</span>
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-surface-sub border border-line">
              <span className="text-xs text-ink-muted block">每月固定水費</span>
              <span className="mt-1 block text-lg font-extrabold font-mono text-ink tabular-nums">
                {formatCurrency(activeContract.water_fee)}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-surface-sub border border-line">
              <span className="text-xs text-ink-muted block">租約押金</span>
              <span className="mt-1 block text-lg font-extrabold font-mono text-ink tabular-nums">
                {formatCurrency(activeContract.deposit_amount)}
              </span>
            </div>
            <div className="col-span-2 lg:col-span-1 p-3.5 rounded-xl bg-pine-50 border border-pine-200">
              <span className="text-xs text-pine-700 font-semibold block">最新電表讀數</span>
              <span className="mt-1 block text-lg font-extrabold font-mono text-pine-900 tabular-nums">
                {latestReading ? `${formatKwh(latestReading.reading_value)} 度` : '-'}
              </span>
              {latestReading && (
                <span className="text-[11px] font-mono text-pine-600 tabular-nums">
                  {latestReading.billing_month}
                  {latestReading.is_initial ? ' (期初)' : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 快捷統計三格 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/tenant/bills" className="arch-card-hover p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-muted">待繳費 / 已逾期</span>
            <Receipt className="w-4 h-4 text-terracotta-500" />
          </div>
          <p className="mt-2.5 text-3xl font-extrabold font-mono text-ink tabular-nums">
            {unpaidBills.length + overdueBills.length}
            <span className="text-sm font-sans font-medium text-ink-subtle ml-1.5">筆</span>
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            含逾期{' '}
            <span className="font-mono font-bold text-status-dangerText">
              {overdueBills.length}
            </span>{' '}
            筆
          </p>
        </Link>

        <Link to="/tenant/bills" className="arch-card-hover p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-muted">查核中（待房東確認）</span>
            <Clock className="w-4 h-4 text-status-warnText" />
          </div>
          <p className="mt-2.5 text-3xl font-extrabold font-mono text-ink tabular-nums">
            {verifyingBills.length}
            <span className="text-sm font-sans font-medium text-ink-subtle ml-1.5">筆</span>
          </p>
          <p className="mt-2 text-xs text-ink-muted">已回報銀行帳號後五碼</p>
        </Link>

        <Link to="/tenant/meter-readings" className="arch-card-hover p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-muted">累計抄表紀錄</span>
            <Zap className="w-4 h-4 text-pine-700" />
          </div>
          <p className="mt-2.5 text-3xl font-extrabold font-mono text-ink tabular-nums">
            {readings.length}
            <span className="text-sm font-sans font-medium text-ink-subtle ml-1.5">筆</span>
          </p>
          <p className="mt-2 text-xs text-pine-700 font-semibold">前往上傳本月電表讀數</p>
        </Link>
      </div>

      {/* Recharts 個人用電分析雙圖表 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 arch-card p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-base font-bold text-ink">歷月獨立用電度數趨勢</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              追蹤每月度數起伏，輕鬆掌握電費變化（單位：度 kWh）
            </p>
          </div>
          {electricityTrend.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-ink-muted bg-surface-sub rounded-xl">
              尚無歷史月結用電紀錄
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={electricityTrend}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="pineElecGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#163A32" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#163A32" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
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
                    width={42}
                  />
                  <Tooltip content={<ElecTrendTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="kwh"
                    stroke="#163A32"
                    strokeWidth={2.5}
                    fill="url(#pineElecGrad)"
                    dot={{ r: 4, fill: '#C86D3B', stroke: '#FFFFFF', strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: '#C86D3B' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 arch-card p-5 sm:p-6 flex flex-col justify-between">
          <div className="mb-3">
            <h2 className="text-base font-bold text-ink">
              {latestBill ? `${latestBill.billing_month} 帳單費用佔比` : '最新帳單費用構成'}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              一眼看懂租金、獨立電費、公電分攤與水費比例
            </p>
          </div>

          {costPie.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-ink-muted bg-surface-sub rounded-xl">
              尚無月結帳單可分析
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4 my-auto">
              <div className="relative w-40 h-40 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={costPie}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={46}
                      outerRadius={70}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {costPie.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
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
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] text-ink-muted">本期總計</span>
                  <span className="text-xs font-extrabold font-mono text-pine-800 tabular-nums mt-0.5">
                    {formatCurrency(latestBill.total_amount)}
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2">
                {costPie.map((item) => {
                  const pct =
                    Number(latestBill.total_amount) > 0
                      ? ((item.value / Number(latestBill.total_amount)) * 100).toFixed(1)
                      : '0.0';
                  return (
                    <div
                      key={item.name}
                      className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-xl bg-surface-sub"
                    >
                      <span className="flex items-center gap-2 font-medium text-ink">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.name}
                      </span>
                      <span className="font-mono font-bold text-ink tabular-nums">
                        {formatCurrency(item.value)}
                        <span className="text-ink-subtle font-normal ml-1">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 近期帳單列表 */}
      {bills.length > 0 && (
        <div className="arch-card overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">近期月結帳單</h2>
            <Link
              to="/tenant/bills"
              className="text-xs font-semibold text-pine-700 hover:text-terracotta-600 transition-colors"
            >
              檢視全部帳單與收據
            </Link>
          </div>
          <div className="divide-y divide-line">
            {bills.slice(0, 4).map((b) => (
              <div
                key={b.bill_id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 hover:bg-surface-sub/60 transition-colors"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-mono font-bold text-ink tabular-nums">
                    {b.billing_month}
                  </span>
                  <StatusBadge status={b.status} />
                  <span className="text-xs text-ink-muted font-mono tabular-nums">
                    截止日：{formatDate(b.due_date)}
                  </span>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <span className="font-mono font-extrabold text-ink tabular-nums">
                    {formatCurrency(b.total_amount)}
                  </span>
                  <Link
                    to="/tenant/bills"
                    className="text-xs font-semibold text-pine-700 hover:text-terracotta-600"
                  >
                    檢視明細
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
