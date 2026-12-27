import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Receipt,
  Plus,
  X,
  Loader2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import StatusBadge from '../../components/common/StatusBadge';
import ConfirmModal from '../../components/common/ConfirmModal';
import BillDetailModal from '../../components/common/BillDetailModal';
import ImageLightbox from '../../components/common/ImageLightbox';
import {
  formatCurrency,
  formatDate,
  formatKwh,
  formatPercent,
  formatRate,
  getCurrentBillingMonth,
  getTodayDate,
} from '../../utils/format';

function getTaipeiDateAfterDays(days) {
  const [y, m, d] = getTodayDate().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export default function LandlordBillsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [bills, setBills] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [readings, setReadings] = useState([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [roomFilter, setRoomFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');

  // 明細、燈箱與核銷/退回 Modal
  const [selectedBill, setSelectedBill] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [verifyTarget, setVerifyTarget] = useState(null); // { bill, action: 'APPROVE' | 'REJECT' }
  const [verifying, setVerifying] = useState(false);

  // 產生帳單 Modal (FR-06)
  const [genOpen, setGenOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genForm, setGenForm] = useState({
    contract_id: '',
    billing_month: getCurrentBillingMonth(),
    due_date: '',
    shared_meter_usages: [],
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const billParams = {};
      if (statusFilter) billParams.status = statusFilter;
      if (roomFilter) billParams.room_id = roomFilter;
      if (monthFilter) billParams.billing_month = monthFilter;

      const [billsRes, contractsRes, roomsRes, readingsRes] = await Promise.all([
        apiClient.get('/bills', { params: billParams }),
        apiClient.get('/contracts'),
        apiClient.get('/rooms'),
        apiClient.get('/meter-readings'),
      ]);
      setBills(billsRes.data?.data?.bills || []);
      setContracts(contractsRes.data?.data?.contracts || []);
      setRooms(roomsRes.data?.data?.rooms || []);
      setReadings(readingsRes.data?.data?.readings || []);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入帳單資料'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, roomFilter, monthFilter, toast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const activeContracts = useMemo(
    () => contracts.filter((c) => c.status === 'ACTIVE'),
    [contracts]
  );

  // 房間／房客下拉篩選選項（顯示物件房號＋目前承租房客姓名或空房）
  const roomFilterOptions = useMemo(() => {
    const activeByRoom = new Map();
    activeContracts.forEach((c) => {
      activeByRoom.set(c.room_id, c);
    });
    return rooms.map((r) => {
      const activeC = activeByRoom.get(r.room_id);
      const tenantLabel = activeC
        ? activeC.tenant_name
        : r.status === 'MAINTENANCE'
          ? '維修中'
          : '空房';
      return {
        room_id: r.room_id,
        label: `${r.property_name} ${r.room_number} — ${tenantLabel}`,
      };
    });
  }, [rooms, activeContracts]);

  // 根據選定合約建立公用電表輸入列
  const buildSharedUsageRows = useCallback(
    (contractId) => {
      const c = activeContracts.find((item) => item.contract_id === contractId);
      if (!c) return [];
      const room = rooms.find((r) => r.room_id === c.room_id);
      const boundMeters = Array.isArray(room?.shared_meters) ? room.shared_meters : [];
      return boundMeters.map((sm) => ({
        shared_meter_id: sm.shared_meter_id,
        meter_name: sm.meter_name,
        split_ratio: Number(sm.split_ratio),
        total_kwh: '0',
        rate: String(Number(c.electricity_rate).toFixed(2)),
      }));
    },
    [activeContracts, rooms]
  );

  const openGenerateModal = () => {
    const firstContract = activeContracts[0];
    const defaultDue = getTaipeiDateAfterDays(10);
    const cId = firstContract?.contract_id || '';
    setGenForm({
      contract_id: cId,
      billing_month: getCurrentBillingMonth(),
      due_date: defaultDue,
      shared_meter_usages: buildSharedUsageRows(cId),
    });
    setGenOpen(true);
  };

  const handleGenContractChange = (contractId) => {
    setGenForm((prev) => ({
      ...prev,
      contract_id: contractId,
      shared_meter_usages: buildSharedUsageRows(contractId),
    }));
  };

  // 即時對應當月正式抄表與上期度數，供房東發帳單前確認計算結果
  const selectedGenContract = activeContracts.find((c) => c.contract_id === genForm.contract_id);
  const billPreview = useMemo(() => {
    if (!selectedGenContract || !genForm.billing_month) return null;
    const roomReadings = readings.filter((r) => r.room_id === selectedGenContract.room_id);
    const currentReading = roomReadings.find(
      (r) => r.billing_month === genForm.billing_month && !r.is_initial
    );
    if (!currentReading) {
      return { hasReading: false };
    }
    const prevCandidates = roomReadings
      .filter(
        (r) =>
          r.reading_id !== currentReading.reading_id &&
          (r.billing_month < genForm.billing_month ||
            (r.billing_month === genForm.billing_month && r.is_initial))
      )
      .sort((a, b) => {
        if (b.billing_month !== a.billing_month) {
          return b.billing_month.localeCompare(a.billing_month);
        }
        const tDiff = new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime();
        if (tDiff !== 0) return tDiff;
        return Number(a.is_initial) - Number(b.is_initial);
      });
    const prevReading = prevCandidates[0];
    if (!prevReading) {
      return { hasReading: false };
    }

    const currVal = Number(currentReading.reading_value);
    const prevVal = Number(prevReading.reading_value);
    const indKwhX10 = Math.round(currVal * 10) - Math.round(prevVal * 10);
    const indKwh = indKwhX10 / 10;
    const rate = Number(selectedGenContract.electricity_rate);
    const indElecAmount = Math.floor((indKwhX10 * Math.round(rate * 100) + 500) / 1000);

    let sharedRawSum = 0;
    for (const sm of genForm.shared_meter_usages) {
      const kwh = Number(sm.total_kwh || 0);
      const r = Number(sm.rate || rate);
      if (Number.isFinite(kwh) && Number.isFinite(r)) {
        sharedRawSum += kwh * r * sm.split_ratio;
      }
    }
    const sharedElecAmount = Math.round(Number(sharedRawSum.toFixed(8)));
    const rentAmount = Math.round(Number(selectedGenContract.base_rent));
    const waterAmount = Math.round(Number(selectedGenContract.water_fee));
    const totalAmount = rentAmount + waterAmount + indElecAmount + sharedElecAmount;

    return {
      hasReading: true,
      prevVal,
      currVal,
      indKwh,
      rate,
      rentAmount,
      waterAmount,
      indElecAmount,
      sharedElecAmount,
      totalAmount,
    };
  }, [selectedGenContract, genForm.billing_month, genForm.shared_meter_usages, readings]);

  const handleGenerateBill = async (e) => {
    e.preventDefault();
    if (!genForm.contract_id || !genForm.billing_month || !genForm.due_date) {
      toast.error('請完整填寫合約、計費月份與繳費截止日');
      return;
    }

    const usagesPayload = genForm.shared_meter_usages.map((sm) => ({
      shared_meter_id: sm.shared_meter_id,
      total_kwh: Number(sm.total_kwh || 0),
      rate: Number(sm.rate),
    }));

    for (const u of usagesPayload) {
      if (!Number.isFinite(u.total_kwh) || u.total_kwh < 0) {
        toast.error('公用電表總用電度數不可小於 0');
        return;
      }
      if (!Number.isFinite(u.rate) || u.rate <= 0) {
        toast.error('公用電表電費單價須大於 0');
        return;
      }
    }

    setGenerating(true);
    try {
      const res = await apiClient.post('/bills/generate', {
        contract_id: genForm.contract_id,
        billing_month: genForm.billing_month,
        due_date: genForm.due_date,
        shared_meter_usages: usagesPayload,
      });
      toast.success(res.data?.message || '月結帳單產生成功');
      setGenOpen(false);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '產生月結帳單失敗'));
    } finally {
      setGenerating(false);
    }
  };

  const handleVerifyConfirm = async (reasonText) => {
    if (!verifyTarget) return;
    setVerifying(true);
    try {
      const payload =
        verifyTarget.action === 'APPROVE'
          ? { action: 'APPROVE' }
          : { action: 'REJECT', reject_reason: reasonText };
      const res = await apiClient.patch(
        `/bills/${verifyTarget.bill.bill_id}/verify`,
        payload
      );
      toast.success(res.data?.message || '帳單狀態已更新');
      setVerifyTarget(null);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '帳單審核操作失敗'));
    } finally {
      setVerifying(false);
    }
  };

  const handleStatusTab = (val) => {
    if (statusFilter !== val) {
      setLoading(true);
    }
    setStatusFilter(val);
    if (val) {
      setSearchParams({ status: val });
    } else {
      setSearchParams({});
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">月結帳單與繳費核銷</h1>
          <p className="text-sm text-slate-500 mt-1">
            一鍵計算當月租金、獨立電費與公電分攤，即時追蹤逾期並核銷房客回報的轉帳後五碼
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchAll}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <button
            type="button"
            onClick={openGenerateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            產生月結帳單
          </button>
        </div>
      </div>

      {/* 狀態與月份篩選 */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { value: '', label: '全部狀態' },
            { value: 'VERIFYING', label: '查核中' },
            { value: 'OVERDUE', label: '已逾期' },
            { value: 'UNPAID', label: '待繳費' },
            { value: 'PAID', label: '已繳費' },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => handleStatusTab(tab.value)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                statusFilter === tab.value
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="依房間或房客篩選帳單"
            value={roomFilter}
            onChange={(e) => {
              setLoading(true);
              setRoomFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">全部房間 / 房客</option>
            {roomFilterOptions.map((opt) => (
              <option key={opt.room_id} value={opt.room_id}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="month"
            value={monthFilter}
            onChange={(e) => {
              setLoading(true);
              setMonthFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {(roomFilter || monthFilter) && (
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRoomFilter('');
                setMonthFilter('');
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 px-2 py-1"
            >
              清除篩選
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="載入帳單清單並同步逾期狀態..." />
      ) : bills.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="目前無符合條件的帳單"
          description="完成當月電表抄表後，即可點擊上方「產生月結帳單」自動結算並發布給房客。"
          actionLabel="產生月結帳單"
          onAction={openGenerateModal}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">房間 / 房客</th>
                  <th className="px-5 py-3 font-semibold">月份 / 截止日</th>
                  <th className="px-5 py-3 font-semibold text-right">獨立電費</th>
                  <th className="px-5 py-3 font-semibold text-right">公電分攤</th>
                  <th className="px-5 py-3 font-semibold text-right">應繳總額</th>
                  <th className="px-5 py-3 font-semibold">狀態 / 回報資訊</th>
                  <th className="px-5 py-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bills.map((b) => (
                  <tr
                    key={b.bill_id}
                    className={`hover:bg-slate-50/70 ${
                      b.status === 'VERIFYING'
                        ? 'bg-amber-50/30'
                        : b.status === 'OVERDUE'
                          ? 'bg-rose-50/20'
                          : ''
                    }`}
                  >
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">
                        {b.property_name} {b.room_number}
                      </p>
                      <p className="text-xs text-slate-500">{b.tenant_name}</p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap tabular-nums">
                      <p className="font-semibold text-slate-800">{b.billing_month}</p>
                      <p className="text-xs text-slate-500">截止：{formatDate(b.due_date)}</p>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums whitespace-nowrap">
                      <p className="font-medium text-slate-800">{formatCurrency(b.ind_elec_amount)}</p>
                      <p className="text-xs text-slate-400">
                        {b.ind_kwh !== null ? `${formatKwh(b.ind_kwh)} 度` : '-'}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {formatCurrency(b.shared_elec_amount)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(b.total_amount)}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={b.status} />
                        {b.account_last_five && ['VERIFYING', 'PAID'].includes(b.status) && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-xs font-bold tabular-nums">
                            後五碼：{b.account_last_five}
                          </span>
                        )}
                        {b.reject_reason && (
                          <span className="text-xs text-rose-600 max-w-[180px] truncate" title={b.reject_reason}>
                            退回：{b.reject_reason}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedBill(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          明細
                        </button>
                        {b.status === 'VERIFYING' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setVerifyTarget({ bill: b, action: 'APPROVE' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              確認收款
                            </button>
                            <button
                              type="button"
                              onClick={() => setVerifyTarget({ bill: b, action: 'REJECT' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              退回
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 產生月結帳單 Modal (FR-06) */}
      {genOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => !generating && setGenOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">執行月結帳單計算與發布</h3>
              <button
                type="button"
                disabled={generating}
                onClick={() => setGenOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateBill} className="p-6 overflow-y-auto space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  選擇有效租約 <span className="text-rose-500">*</span>
                </label>
                {activeContracts.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    目前無有效中租約，請先建立租約並完成當月抄表。
                  </p>
                ) : (
                  <select
                    value={genForm.contract_id}
                    onChange={(e) => handleGenContractChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {activeContracts.map((c) => (
                      <option key={c.contract_id} value={c.contract_id}>
                        {c.property_name} {c.room_number} — 房客：{c.tenant_name}（月租{' '}
                        {formatCurrency(c.base_rent)}）
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    計費月份 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="month"
                    required
                    value={genForm.billing_month}
                    onChange={(e) => setGenForm((p) => ({ ...p, billing_month: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    繳費截止日期 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={genForm.due_date}
                    onChange={(e) => setGenForm((p) => ({ ...p, due_date: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* 該房綁定之公電表輸入 */}
              {genForm.shared_meter_usages.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <h4 className="text-sm font-semibold text-slate-900">
                    該房綁定之公用電表當月度數輸入
                  </h4>
                  {genForm.shared_meter_usages.map((sm, idx) => (
                    <div
                      key={sm.shared_meter_id}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">{sm.meter_name}</span>
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold tabular-nums">
                          本房分攤比例：{formatPercent(sm.split_ratio)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            當月公電總用電 (度)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={sm.total_kwh}
                            onChange={(e) =>
                              setGenForm((prev) => ({
                                ...prev,
                                shared_meter_usages: prev.shared_meter_usages.map((item, i) =>
                                  i === idx ? { ...item, total_kwh: e.target.value } : item
                                ),
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            公電每度單價 (元)
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={sm.rate}
                            onChange={(e) =>
                              setGenForm((prev) => ({
                                ...prev,
                                shared_meter_usages: prev.shared_meter_usages.map((item, i) =>
                                  i === idx ? { ...item, rate: e.target.value } : item
                                ),
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 即時計算公式預覽 */}
              {billPreview && !billPreview.hasReading ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900 space-y-1">
                    <p className="font-bold">該房間於 {genForm.billing_month} 尚未上傳正式抄表紀錄</p>
                    <p>
                      結算前必須先有該月份的正式電表讀數。請先至{' '}
                      <Link
                        to="/landlord/meter-readings"
                        onClick={() => setGenOpen(false)}
                        className="underline font-semibold"
                      >
                        抄表紀錄與代抄
                      </Link>{' '}
                      完成抄表。
                    </p>
                  </div>
                </div>
              ) : billPreview?.hasReading ? (
                <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2 text-xs">
                  <p className="font-bold text-indigo-900 text-sm">出帳金額即時試算預覽</p>
                  <div className="grid grid-cols-2 gap-y-1.5 text-slate-700 tabular-nums">
                    <span>每月基本租金</span>
                    <span className="text-right font-semibold">{formatCurrency(billPreview.rentAmount)}</span>
                    <span>每月固定水費</span>
                    <span className="text-right font-semibold">{formatCurrency(billPreview.waterAmount)}</span>
                    <span>
                      獨立電費 ({formatKwh(billPreview.currVal)} − {formatKwh(billPreview.prevVal)} ={' '}
                      {formatKwh(billPreview.indKwh)} 度 × {formatRate(billPreview.rate)})
                    </span>
                    <span className="text-right font-semibold">{formatCurrency(billPreview.indElecAmount)}</span>
                    <span>公電分攤電費</span>
                    <span className="text-right font-semibold">{formatCurrency(billPreview.sharedElecAmount)}</span>
                  </div>
                  <div className="pt-2 border-t border-indigo-200 flex items-center justify-between text-sm font-extrabold text-indigo-900 tabular-nums">
                    <span>預估應繳總金額</span>
                    <span>{formatCurrency(billPreview.totalAmount)}</span>
                  </div>
                </div>
              ) : null}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => setGenOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={generating || activeContracts.length === 0 || !billPreview?.hasReading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {generating && <Loader2 className="w-4 h-4 animate-spin" />}
                  確認產生並發布帳單
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 核銷 / 退回二次確認 Modal */}
      <ConfirmModal
        isOpen={Boolean(verifyTarget)}
        variant={verifyTarget?.action === 'APPROVE' ? 'success' : 'danger'}
        title={
          verifyTarget?.action === 'APPROVE'
            ? '確認款項已入帳並核銷帳單？'
            : '退回房客繳費回報？'
        }
        description={
          verifyTarget?.action === 'APPROVE'
            ? `請確認已收到「${verifyTarget?.bill?.property_name} ${verifyTarget?.bill?.room_number}」金額 ${formatCurrency(verifyTarget?.bill?.total_amount)}（房客回報帳號後五碼：${verifyTarget?.bill?.account_last_five}）。確認後帳單將變為已繳費並記錄核銷時間。`
            : `退回「${verifyTarget?.bill?.property_name} ${verifyTarget?.bill?.room_number}（後五碼：${verifyTarget?.bill?.account_last_five}）」後，帳單將退回待繳費，並顯示您填寫的退回原因給房客。`
        }
        confirmText={verifyTarget?.action === 'APPROVE' ? '確認入帳核銷' : '確認退回'}
        requireInput={verifyTarget?.action === 'REJECT'}
        inputLabel="退回原因說明"
        inputPlaceholder="例：查無此末五碼入帳紀錄，或轉帳金額短少 500 元，請重新核對"
        loading={verifying}
        onConfirm={handleVerifyConfirm}
        onClose={() => setVerifyTarget(null)}
      />

      {/* 帳單透明公式明細視窗 */}
      <BillDetailModal
        bill={selectedBill}
        onClose={() => setSelectedBill(null)}
        onPreviewImage={(url, caption) => setLightbox({ url, caption })}
      />

      <ImageLightbox
        imageUrl={lightbox?.url}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
