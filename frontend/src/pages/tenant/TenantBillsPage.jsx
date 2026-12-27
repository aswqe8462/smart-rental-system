import React, { useCallback, useEffect, useState } from 'react';
import {
  Receipt,
  RefreshCw,
  Eye,
  CreditCard,
  AlertTriangle,
  X,
  Loader2,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import StatusBadge from '../../components/common/StatusBadge';
import BillDetailModal from '../../components/common/BillDetailModal';
import ImageLightbox from '../../components/common/ImageLightbox';
import {
  formatCurrency,
  formatDate,
  formatKwh,
} from '../../utils/format';
import { LAST_FIVE_REGEX } from '../../utils/validators';

function getLocalDateTimeInputValue() {
  const now = new Date();
  const tzOffsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

export default function TenantBillsPage() {
  const toast = useToast();
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const [detailBill, setDetailBill] = useState(null);
  const [lightbox, setLightbox] = useState(null);

  // 回報繳費 Modal (FR-08)
  const [payBill, setPayBill] = useState(null);
  const [accountLastFive, setAccountLastFive] = useState('');
  const [paidAtLocal, setPaidAtLocal] = useState(getLocalDateTimeInputValue());
  const [payError, setPayError] = useState('');
  const [paying, setPaying] = useState(false);

  const fetchBills = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      const res = await apiClient.get('/bills', { params });
      setBills(res.data?.data?.bills || []);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入帳單清單'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    fetchBills();
  }, [fetchBills]);

  const openPayModal = (bill) => {
    setPayBill(bill);
    setAccountLastFive('');
    setPaidAtLocal(getLocalDateTimeInputValue());
    setPayError('');
  };

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    const cleaned = accountLastFive.trim();
    if (!LAST_FIVE_REGEX.test(cleaned)) {
      setPayError('請輸入正確的 5 位數字銀行帳號後五碼（例：54321）');
      return;
    }

    setPaying(true);
    try {
      const payload = {
        account_last_five: cleaned,
        paid_at: paidAtLocal ? new Date(paidAtLocal).toISOString() : undefined,
      };
      const res = await apiClient.patch(`/bills/${payBill.bill_id}/pay`, payload);
      toast.success(res.data?.message || '繳費資訊已提交，等待房東核銷');
      setPayBill(null);
      await fetchBills();
    } catch (err) {
      toast.error(getErrorMessage(err, '提交繳費回報失敗'));
    } finally {
      setPaying(false);
    }
  };

  const overdueCount = bills.filter((b) => b.status === 'OVERDUE').length;
  const rejectedBills = bills.filter((b) => b.reject_reason && b.status !== 'PAID');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">我的帳單與繳費回報</h1>
          <p className="text-sm text-slate-500 mt-1">
            檢視歷期租金、獨立電費與公電分攤透明明細，完成轉帳後可線上回報銀行帳號後五碼
          </p>
        </div>
        <button
          type="button"
          onClick={fetchBills}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          重新整理
        </button>
      </div>

      {/* 逾期與退回醒目提醒 */}
      {overdueCount > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-3 text-sm text-rose-900">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>
            您目前有 <strong className="tabular-nums">{overdueCount}</strong> 筆逾期未繳帳單，請儘速轉帳並點擊「回報已轉帳」。
          </span>
        </div>
      )}

      {rejectedBills.map((rb) => (
        <div
          key={`rej-${rb.bill_id}`}
          className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-sm text-amber-950"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {rb.billing_month} 帳單被房東退回繳費回報
            </p>
            <p className="text-amber-800 mt-0.5">退回原因：{rb.reject_reason}</p>
          </div>
        </div>
      ))}

      {/* 狀態篩選 */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { value: '', label: '全部帳單' },
          { value: 'UNPAID', label: '待繳費' },
          { value: 'OVERDUE', label: '已逾期' },
          { value: 'VERIFYING', label: '查核中' },
          { value: 'PAID', label: '已繳費' },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => {
              if (statusFilter !== tab.value) {
                setLoading(true);
                setStatusFilter(tab.value);
              }
            }}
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

      {loading ? (
        <LoadingSpinner text="載入我的帳單中..." />
      ) : bills.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="目前尚無月結帳單"
          description="房東完成每月結算發布後，您的帳單與透明電費明細將自動顯示於此。"
        />
      ) : (
        <div className="space-y-4">
          {/* 桌機版表格 + 手機版卡片化呈現 */}
          <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 font-semibold">計費月份 / 房間</th>
                    <th className="px-5 py-3 font-semibold text-right">租金＋水費</th>
                    <th className="px-5 py-3 font-semibold text-right">獨立電費</th>
                    <th className="px-5 py-3 font-semibold text-right">公電分攤</th>
                    <th className="px-5 py-3 font-semibold text-right">應繳總額</th>
                    <th className="px-5 py-3 font-semibold">狀態 / 截止日</th>
                    <th className="px-5 py-3 font-semibold text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bills.map((b) => {
                    const canPay = b.status === 'UNPAID' || b.status === 'OVERDUE';
                    return (
                      <tr
                        key={b.bill_id}
                        className={`hover:bg-slate-50/70 ${
                          b.status === 'OVERDUE' ? 'bg-rose-50/20' : ''
                        }`}
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="font-bold text-slate-900 tabular-nums">{b.billing_month}</p>
                          <p className="text-xs text-slate-500">
                            {b.property_name} {b.room_number}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-slate-700 whitespace-nowrap">
                          {formatCurrency(Number(b.rent_amount) + Number(b.water_amount))}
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
                        <td className="px-5 py-3.5 text-right font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(b.total_amount)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={b.status} />
                            <span className="text-xs text-slate-500 tabular-nums">
                              截止：{formatDate(b.due_date)}
                            </span>
                            {b.account_last_five && (
                              <span className="text-xs text-amber-700 font-semibold tabular-nums">
                                後五碼：{b.account_last_five}
                              </span>
                            )}
                            {b.reject_reason && b.status !== 'PAID' && (
                              <span className="text-xs text-rose-600 max-w-[200px] truncate" title={b.reject_reason}>
                                退回：{b.reject_reason}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailBill(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              明細
                            </button>
                            {canPay && (
                              <button
                                type="button"
                                onClick={() => openPayModal(b)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-sm"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                回報已轉帳
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 手機版卡片化清單 (375px 無水平溢出) */}
          <div className="md:hidden space-y-3">
            {bills.map((b) => {
              const canPay = b.status === 'UNPAID' || b.status === 'OVERDUE';
              return (
                <div
                  key={`card-${b.bill_id}`}
                  className={`bg-white rounded-xl border p-4 shadow-sm space-y-3 ${
                    b.status === 'OVERDUE' ? 'border-rose-300' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 tabular-nums">
                        {b.billing_month} 帳單
                      </p>
                      <p className="text-xs text-slate-500">
                        {b.property_name} {b.room_number} ・ 截止 {formatDate(b.due_date)}
                      </p>
                    </div>
                    <StatusBadge status={b.status} />
                  </div>

                  {b.reject_reason && b.status !== 'PAID' && (
                    <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                      房東退回原因：{b.reject_reason}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-3 tabular-nums">
                    <div>
                      <span className="text-slate-500 block">租金＋水費</span>
                      <span className="font-semibold text-slate-800">
                        {formatCurrency(Number(b.rent_amount) + Number(b.water_amount))}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 block">獨立電費 / 公電</span>
                      <span className="font-semibold text-slate-800">
                        {formatCurrency(b.ind_elec_amount)} / {formatCurrency(b.shared_elec_amount)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <span className="text-xs text-slate-500 block">應繳總額</span>
                      <span className="text-lg font-extrabold text-indigo-700 tabular-nums">
                        {formatCurrency(b.total_amount)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailBill(b)}
                        className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold"
                      >
                        明細
                      </button>
                      {canPay && (
                        <button
                          type="button"
                          onClick={() => openPayModal(b)}
                          className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                        >
                          回報已轉帳
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 回報已轉帳 Modal (FR-08) */}
      {payBill && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => !paying && setPayBill(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">回報匯款繳費資訊</h3>
              <button
                type="button"
                disabled={paying}
                onClick={() => setPayBill(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePaySubmit} className="p-6 space-y-4">
              <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-100 flex items-center justify-between">
                <div>
                  <p className="text-xs text-indigo-700 font-medium">
                    {payBill.property_name} {payBill.room_number} ・ {payBill.billing_month}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    截止日：{formatDate(payBill.due_date)}
                  </p>
                </div>
                <p className="text-xl font-extrabold text-indigo-900 tabular-nums">
                  {formatCurrency(payBill.total_amount)}
                </p>
              </div>

              {payBill.reject_reason && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  上次退回原因：{payBill.reject_reason}
                </div>
              )}

              <div>
                <label htmlFor="account-last-five" className="block text-sm font-medium text-slate-700 mb-1.5">
                  匯款銀行帳號後五碼 <span className="text-rose-500">*</span>
                </label>
                <input
                  id="account-last-five"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  required
                  value={accountLastFive}
                  onChange={(e) => {
                    setAccountLastFive(e.target.value.replace(/\D/g, '').slice(0, 5));
                    if (payError) setPayError('');
                  }}
                  placeholder="請輸入 5 位數字，例：54321"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-bold tracking-widest tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {payError && <p className="mt-1.5 text-xs text-rose-600">{payError}</p>}
              </div>

              <div>
                <label htmlFor="paid-at-input" className="block text-sm font-medium text-slate-700 mb-1.5">
                  轉帳時間
                </label>
                <input
                  id="paid-at-input"
                  type="datetime-local"
                  value={paidAtLocal}
                  onChange={(e) => setPaidAtLocal(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => setPayBill(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={paying}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {paying && <Loader2 className="w-4 h-4 animate-spin" />}
                  提交查核
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BillDetailModal
        bill={detailBill}
        onClose={() => setDetailBill(null)}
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
