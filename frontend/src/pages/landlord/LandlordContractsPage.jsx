import React, { useCallback, useEffect, useState } from 'react';
import { FileSignature, Plus, X, Loader2, RefreshCw, Ban } from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import StatusBadge from '../../components/common/StatusBadge';
import ConfirmModal from '../../components/common/ConfirmModal';
import { formatCurrency, formatDate, formatRate, getTodayDate } from '../../utils/format';
import { EMAIL_REGEX } from '../../utils/validators';

function getTaipeiDateAfterYears(years) {
  const [y, m, d] = getTodayDate().split('-').map(Number);
  const dt = new Date(Date.UTC(y + years, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export default function LandlordContractsPage() {
  const toast = useToast();
  const [contracts, setContracts] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [terminateTarget, setTerminateTarget] = useState(null);
  const [terminating, setTerminating] = useState(false);

  const [form, setForm] = useState({
    room_id: '',
    tenant_email: '',
    start_date: getTodayDate(),
    end_date: '',
    deposit_amount: '0',
    initial_meter_reading: '',
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, rRes] = await Promise.all([
        apiClient.get('/contracts'),
        apiClient.get('/rooms'),
      ]);
      setContracts(cRes.data?.data?.contracts || []);
      setRooms(rRes.data?.data?.rooms || []);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入租約與房間資料'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const vacantRooms = rooms.filter((r) => r.status === 'VACANT');
  const selectedRoom = rooms.find((r) => r.room_id === form.room_id);

  const openCreateModal = () => {
    const today = getTodayDate();
    const defaultEnd = getTaipeiDateAfterYears(1);
    const firstVacant = vacantRooms[0];
    setForm({
      room_id: firstVacant?.room_id || '',
      tenant_email: '',
      start_date: today,
      end_date: defaultEnd,
      deposit_amount: firstVacant ? String(Number(firstVacant.base_rent) * 2) : '0',
      initial_meter_reading: '',
    });
    setModalOpen(true);
  };

  const handleRoomChange = (roomId) => {
    const r = rooms.find((item) => item.room_id === roomId);
    setForm((prev) => ({
      ...prev,
      room_id: roomId,
      deposit_amount: r ? String(Number(r.base_rent) * 2) : prev.deposit_amount,
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.room_id) {
      toast.error('請選擇要簽約的空房');
      return;
    }
    if (!EMAIL_REGEX.test(form.tenant_email.trim())) {
      toast.error('請輸入有效的房客電子信箱');
      return;
    }
    if (!form.start_date || !form.end_date || form.end_date <= form.start_date) {
      toast.error('租約結束日必須晚於開始日');
      return;
    }
    const initVal = Number(form.initial_meter_reading);
    if (form.initial_meter_reading === '' || !Number.isFinite(initVal) || initVal < 0) {
      toast.error('請輸入大於或等於 0 的起租期初電表度數');
      return;
    }
    const depositVal = Number(form.deposit_amount || 0);
    if (!Number.isFinite(depositVal) || depositVal < 0) {
      toast.error('押金金額不可小於 0');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post('/contracts', {
        room_id: form.room_id,
        tenant_email: form.tenant_email.trim().toLowerCase(),
        start_date: form.start_date,
        end_date: form.end_date,
        deposit_amount: depositVal,
        initial_meter_reading: initVal,
      });
      toast.success(res.data?.message || '租賃合約建立成功');
      setModalOpen(false);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '建立合約失敗'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleTerminate = async () => {
    if (!terminateTarget) return;
    setTerminating(true);
    try {
      const res = await apiClient.patch(`/contracts/${terminateTarget.contract_id}/terminate`);
      toast.success(res.data?.message || '合約已提前終止，房間恢復為空房');
      setTerminateTarget(null);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '終止合約失敗'));
    } finally {
      setTerminating(false);
    }
  };

  const filteredContracts = statusFilter
    ? contracts.filter((c) => c.status === statusFilter)
    : contracts;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">租賃合約管理</h1>
          <p className="text-sm text-slate-500 mt-1">
            為空房綁定房客並記錄起租期初電表度數；解約後房間將自動恢復為空房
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
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            建立租賃合約
          </button>
        </div>
      </div>

      {/* 狀態篩選 */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { value: '', label: `全部 (${contracts.length})` },
          {
            value: 'ACTIVE',
            label: `有效中 (${contracts.filter((c) => c.status === 'ACTIVE').length})`,
          },
          {
            value: 'TERMINATED',
            label: `已解約 (${contracts.filter((c) => c.status === 'TERMINATED').length})`,
          },
          {
            value: 'EXPIRED',
            label: `已到期 (${contracts.filter((c) => c.status === 'EXPIRED').length})`,
          },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setStatusFilter(tab.value)}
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
        <LoadingSpinner text="載入租約清單中..." />
      ) : filteredContracts.length === 0 ? (
        <EmptyState
          icon={FileSignature}
          title="尚無租賃合約紀錄"
          description="選擇空房與已註冊的房客 Email，即可建立有效租約並記錄起租期初度數。"
          actionLabel="建立租賃合約"
          onAction={openCreateModal}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">房間</th>
                  <th className="px-5 py-3 font-semibold">承租房客</th>
                  <th className="px-5 py-3 font-semibold">合約期間</th>
                  <th className="px-5 py-3 font-semibold text-right">月租 / 電價</th>
                  <th className="px-5 py-3 font-semibold text-right">押金</th>
                  <th className="px-5 py-3 font-semibold">狀態</th>
                  <th className="px-5 py-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredContracts.map((c) => (
                  <tr key={c.contract_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{c.property_name}</p>
                      <p className="text-xs text-slate-500">房號：{c.room_number}</p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{c.tenant_name}</p>
                      <p className="text-xs text-slate-500">{c.tenant_email}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {formatDate(c.start_date)} ～ {formatDate(c.end_date)}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{formatCurrency(c.base_rent)}</p>
                      <p className="text-xs text-slate-500">
                        {formatRate(c.electricity_rate)} 元/度・水 {formatCurrency(c.water_fee)}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(c.deposit_amount)}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {c.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => setTerminateTarget(c)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          提前解約
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 建立租約 Modal (FR-04) */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">建立租賃合約</h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  選擇出租空房 <span className="text-rose-500">*</span>
                </label>
                {vacantRooms.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    目前沒有空房可供簽約，請先至「房間與公電分攤」新增房間或先解除舊租約。
                  </p>
                ) : (
                  <select
                    value={form.room_id}
                    onChange={(e) => handleRoomChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {vacantRooms.map((r) => (
                      <option key={r.room_id} value={r.room_id}>
                        {r.property_name} - {r.room_number} 號房（月租 {formatCurrency(r.base_rent)}）
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* 唯讀預覽所選房間之月租、電價與水費（對齊後端 Rooms 表規格） */}
              {selectedRoom && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">房間月租</span>
                    <span className="font-bold text-slate-900 tabular-nums text-sm">
                      {formatCurrency(selectedRoom.base_rent)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">獨立電費單價</span>
                    <span className="font-bold text-slate-900 tabular-nums text-sm">
                      {formatRate(selectedRoom.electricity_rate)} 元/度
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">固定水費</span>
                    <span className="font-bold text-slate-900 tabular-nums text-sm">
                      {formatCurrency(selectedRoom.water_fee)}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  房客電子信箱 (須已註冊且啟用中) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={form.tenant_email}
                  onChange={(e) => setForm((p) => ({ ...p, tenant_email: e.target.value }))}
                  placeholder="tenant@example.com"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    起租日期 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={form.start_date}
                    onChange={(e) => setForm((p) => ({ ...p, start_date: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    到期日期 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={form.end_date}
                    onChange={(e) => setForm((p) => ({ ...p, end_date: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    押金金額 (元)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.deposit_amount}
                    onChange={(e) => setForm((p) => ({ ...p, deposit_amount: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    起租期初電表度數 (度) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    required
                    value={form.initial_meter_reading}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, initial_meter_reading: e.target.value }))
                    }
                    placeholder="例：1250.5"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting || vacantRooms.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  確認簽約並寫入期初度數
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 解約二次確認 */}
      <ConfirmModal
        isOpen={Boolean(terminateTarget)}
        variant="danger"
        title="確認提前終止此租約？"
        description={`終止「${terminateTarget?.property_name} ${terminateTarget?.room_number}（房客：${terminateTarget?.tenant_name}）」的合約後，合約狀態將改為已解約，且房間會立即恢復為空房。`}
        confirmText="確認終止租約"
        loading={terminating}
        onConfirm={handleTerminate}
        onClose={() => setTerminateTarget(null)}
      />
    </div>
  );
}
