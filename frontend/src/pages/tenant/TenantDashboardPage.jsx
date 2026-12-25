import React, { useCallback, useEffect, useState } from 'react';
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
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import StatusBadge from '../../components/common/StatusBadge';
import {
  formatCurrency,
  formatDate,
  formatKwh,
  formatRate,
} from '../../utils/format';

export default function TenantDashboardPage() {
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

  if (loading) {
    return <LoadingSpinner text="載入我的租屋資訊中..." />;
  }

  const { contracts, bills, readings } = data;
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">我的租屋總覽</h1>
          <p className="text-sm text-slate-500 mt-1">
            檢視目前承租房間與合約費率，快速完成每月電表抄表與帳單繳費回報
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={fetchAll}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          {activeContract && (
            <Link
              to="/tenant/meter-readings"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow-sm"
            >
              <Zap className="w-4 h-4" />
              上傳本月電表讀數
            </Link>
          )}
        </div>
      </div>

      {/* 逾期或被退回提醒 */}
      {(overdueBills.length > 0 || rejectedBills.length > 0) && (
        <div className="space-y-3">
          {overdueBills.length > 0 && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <p className="text-sm text-rose-900">
                  您有 <span className="font-bold tabular-nums">{overdueBills.length}</span>{' '}
                  筆帳單已逾期未繳（OVERDUE），請儘速完成轉帳並回報匯款帳號後五碼。
                </p>
              </div>
              <Link
                to="/tenant/bills"
                className="inline-flex items-center gap-1 text-sm font-semibold text-rose-800 hover:text-rose-950 shrink-0"
              >
                立即前往繳費回報 <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {rejectedBills.map((rb) => (
            <div
              key={rb.bill_id}
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm text-amber-950">
                  <p className="font-bold">
                    {rb.billing_month} 帳單之繳費回報已被房東退回，請重新核對並提交：
                  </p>
                  <p className="text-amber-800 mt-0.5">退回原因：{rb.reject_reason}</p>
                </div>
              </div>
              <Link
                to="/tenant/bills"
                className="inline-flex items-center gap-1 text-sm font-semibold text-amber-900 hover:underline shrink-0"
              >
                重新回報 <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* 目前承租房間與有效合約卡片 */}
      {!activeContract ? (
        <EmptyState
          icon={Home}
          title="目前尚未綁定有效租賃合約"
          description="請將您註冊時使用的電子信箱提供給房東，待房東於系統建立租賃合約後，即可於此檢視房間資訊與進行每月抄表。"
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-5 bg-gradient-to-r from-indigo-600 to-slate-900 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/15 text-indigo-100">
                  目前承租中
                </span>
                <span className="text-xs text-indigo-100 tabular-nums inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatDate(activeContract.start_date)} ～ {formatDate(activeContract.end_date)}
                </span>
              </div>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight">
                {activeContract.property_name} ・ {activeContract.room_number} 號房
              </h2>
            </div>

            <div className="sm:text-right text-indigo-100 text-xs space-y-1">
              <p className="font-semibold text-white text-sm">
                房東：{activeContract.landlord_name}
              </p>
              <p className="inline-flex items-center gap-1 tabular-nums">
                <Phone className="w-3.5 h-3.5" />
                {activeContract.landlord_phone}
              </p>
            </div>
          </div>

          <div className="p-6 grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs text-slate-500 block">每月基本租金</span>
              <span className="mt-1 block text-lg font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(activeContract.base_rent)}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs text-slate-500 block">獨立電費單價</span>
              <span className="mt-1 block text-lg font-extrabold text-slate-900 tabular-nums">
                {formatRate(activeContract.electricity_rate)}{' '}
                <span className="text-xs font-medium text-slate-500">元/度</span>
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs text-slate-500 block">每月固定水費</span>
              <span className="mt-1 block text-lg font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(activeContract.water_fee)}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs text-slate-500 block">租約押金</span>
              <span className="mt-1 block text-lg font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(activeContract.deposit_amount)}
              </span>
            </div>
            <div className="col-span-2 lg:col-span-1 p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100">
              <span className="text-xs text-indigo-700 block">最新電表讀數</span>
              <span className="mt-1 block text-lg font-extrabold text-indigo-900 tabular-nums">
                {latestReading ? `${formatKwh(latestReading.reading_value)} 度` : '-'}
              </span>
              {latestReading && (
                <span className="text-[11px] text-indigo-600 tabular-nums">
                  {latestReading.billing_month}
                  {latestReading.is_initial ? ' (期初)' : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 帳單概況與近期帳單 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Link
          to="/tenant/bills"
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:border-indigo-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">待繳費 / 已逾期</span>
            <Receipt className="w-5 h-5 text-orange-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums">
            {unpaidBills.length + overdueBills.length}
            <span className="text-sm font-medium text-slate-400 ml-1">筆</span>
          </p>
          <p className="mt-2 text-xs text-slate-500">
            含逾期 <span className="font-bold text-rose-600 tabular-nums">{overdueBills.length}</span> 筆
          </p>
        </Link>

        <Link
          to="/tenant/bills"
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:border-indigo-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">查核中（等待房東確認）</span>
            <Clock className="w-5 h-5 text-amber-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums">
            {verifyingBills.length}
            <span className="text-sm font-medium text-slate-400 ml-1">筆</span>
          </p>
          <p className="mt-2 text-xs text-slate-500">已回報銀行帳號後五碼</p>
        </Link>

        <Link
          to="/tenant/meter-readings"
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:border-indigo-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">累計抄表紀錄</span>
            <Zap className="w-5 h-5 text-indigo-600" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums">
            {readings.length}
            <span className="text-sm font-medium text-slate-400 ml-1">筆</span>
          </p>
          <p className="mt-2 text-xs text-indigo-600 font-medium">前往上傳本月讀數 →</p>
        </Link>
      </div>

      {/* 近期帳單列表 */}
      {bills.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">近期月結帳單</h2>
            <Link
              to="/tenant/bills"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              檢視全部帳單與明細 →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {bills.slice(0, 4).map((b) => (
              <div
                key={b.bill_id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-bold text-slate-900 tabular-nums">{b.billing_month}</span>
                  <StatusBadge status={b.status} />
                  <span className="text-xs text-slate-500 tabular-nums">
                    截止日：{formatDate(b.due_date)}
                  </span>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <span className="font-extrabold text-slate-900 tabular-nums">
                    {formatCurrency(b.total_amount)}
                  </span>
                  <Link
                    to="/tenant/bills"
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    檢視 / 繳費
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
