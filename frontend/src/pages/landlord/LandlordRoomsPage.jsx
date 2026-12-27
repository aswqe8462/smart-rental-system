import React, { useCallback, useEffect, useState } from 'react';
import {
  DoorOpen,
  Plus,
  Trash2,
  X,
  Loader2,
  RefreshCw,
  AlertCircle,
  Pencil,
  Info,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import StatusBadge from '../../components/common/StatusBadge';
import { formatCurrency, formatPercent, formatRate } from '../../utils/format';

export default function LandlordRoomsPage() {
  const toast = useToast();
  const [rooms, setRooms] = useState([]);
  const [sharedMeters, setSharedMeters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    property_name: '',
    room_number: '',
    base_rent: '',
    electricity_rate: '5.00',
    water_fee: '100',
    status: 'VACANT',
    shared_meters: [],
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [roomsRes, smRes] = await Promise.all([
        apiClient.get('/rooms'),
        apiClient.get('/shared-meters'),
      ]);
      setRooms(roomsRes.data?.data?.rooms || []);
      setSharedMeters(smRes.data?.data?.shared_meters || []);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入房間與公電表資料'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const resetForm = () => {
    setEditingRoom(null);
    setForm({
      property_name: '',
      room_number: '',
      base_rent: '',
      electricity_rate: '5.00',
      water_fee: '100',
      status: 'VACANT',
      shared_meters: [],
    });
  };

  const openCreateModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditModal = (room) => {
    setEditingRoom(room);
    setForm({
      property_name: room.property_name || '',
      room_number: room.room_number || '',
      base_rent: String(Number(room.base_rent ?? 0)),
      electricity_rate: String(Number(room.electricity_rate ?? 5).toFixed(2)),
      water_fee: String(Number(room.water_fee ?? 0)),
      status: room.status || 'VACANT',
      shared_meters: Array.isArray(room.shared_meters)
        ? room.shared_meters.map((sm) => ({
            shared_meter_id: sm.shared_meter_id,
            split_ratio: String(Number(sm.split_ratio)),
          }))
        : [],
    });
    setModalOpen(true);
  };

  // 取得指定公電表「扣除目前正在編輯的房間原佔用比例後」的其他房間累計比例
  const getOtherRoomsRatio = (sharedMeterId) => {
    const meter = sharedMeters.find((m) => m.shared_meter_id === sharedMeterId);
    const total = Number(meter?.total_split_ratio || 0);
    if (!editingRoom || !Array.isArray(editingRoom.shared_meters)) {
      return total;
    }
    const orig = editingRoom.shared_meters.find((sm) => sm.shared_meter_id === sharedMeterId);
    const origRatio = orig ? Number(orig.split_ratio || 0) : 0;
    const diffUnits = Math.max(0, Math.round(total * 10000) - Math.round(origRatio * 10000));
    return diffUnits / 10000;
  };

  const addSharedMeterRow = () => {
    const usedIds = new Set(form.shared_meters.map((s) => s.shared_meter_id));
    const available = sharedMeters.find((m) => !usedIds.has(m.shared_meter_id));
    if (!available) {
      toast.warning('所有公用電表皆已加入綁定清單');
      return;
    }
    const existingOthers = getOtherRoomsRatio(available.shared_meter_id);
    const remain = Math.max(0, Math.round((1 - existingOthers) * 10000) / 10000);
    setForm((prev) => ({
      ...prev,
      shared_meters: [
        ...prev.shared_meters,
        {
          shared_meter_id: available.shared_meter_id,
          split_ratio: remain > 0 ? String(Math.min(0.25, remain)) : '',
        },
      ],
    }));
  };

  const updateSharedMeterRow = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      shared_meters: prev.shared_meters.map((row, i) =>
        i === idx ? { ...row, [key]: value } : row
      ),
    }));
  };

  const removeSharedMeterRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      shared_meters: prev.shared_meters.filter((_, i) => i !== idx),
    }));
  };

  // 即時驗證各公電表綁定比例是否超額（編輯模式自動扣除本房原本佔用比例）
  const getMeterValidation = (row) => {
    const meter = sharedMeters.find((m) => m.shared_meter_id === row.shared_meter_id);
    if (!meter) return { valid: false, message: '請選擇公用電表' };
    const existing = getOtherRoomsRatio(row.shared_meter_id);
    const inputRatio = Number(row.split_ratio);
    if (
      row.split_ratio === '' ||
      !Number.isFinite(inputRatio) ||
      inputRatio <= 0 ||
      inputRatio > 1
    ) {
      return {
        valid: false,
        existing,
        newTotal: existing,
        message: '分攤比例須大於 0 且 ≤ 1.0000',
      };
    }
    const totalUnits = Math.round(existing * 10000) + Math.round(inputRatio * 10000);
    const newTotal = totalUnits / 10000;
    if (totalUnits > 10000) {
      return {
        valid: false,
        existing,
        newTotal,
        message: `累計將達 ${(newTotal * 100).toFixed(2)}%，超過 100.00% 上限`,
      };
    }
    return { valid: true, existing, newTotal, message: '' };
  };

  const hasSharedMeterError = form.shared_meters.some((row) => !getMeterValidation(row).valid);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.property_name.trim() || !form.room_number.trim()) {
      toast.error('請填寫物件名稱與房號');
      return;
    }

    const baseRent = Number(form.base_rent);
    const elecRate = Number(form.electricity_rate);
    const waterFee = Number(form.water_fee || 0);

    if (form.base_rent === '' || !Number.isFinite(baseRent) || baseRent < 0) {
      toast.error('基本租金須為大於等於 0 的數值');
      return;
    }
    if (!Number.isFinite(elecRate) || elecRate < 1 || elecRate > 15) {
      toast.error('每度電費單價須介於 1.00 至 15.00 之間');
      return;
    }
    if (!Number.isFinite(waterFee) || waterFee < 0) {
      toast.error('固定水費須為大於等於 0 的數值');
      return;
    }

    // 檢查公電表重複與超額
    const seen = new Set();
    for (const row of form.shared_meters) {
      if (seen.has(row.shared_meter_id)) {
        toast.error('同一間房不可重複綁定相同公用電表');
        return;
      }
      seen.add(row.shared_meter_id);
      const check = getMeterValidation(row);
      if (!check.valid) {
        toast.error(check.message);
        return;
      }
    }

    const payload = {
      property_name: form.property_name.trim(),
      room_number: form.room_number.trim(),
      base_rent: baseRent,
      electricity_rate: elecRate,
      water_fee: waterFee,
      shared_meters: form.shared_meters.map((m) => ({
        shared_meter_id: m.shared_meter_id,
        split_ratio: Number(m.split_ratio),
      })),
    };

    if (editingRoom && editingRoom.status !== 'OCCUPIED') {
      payload.status = form.status;
    }

    setSubmitting(true);
    try {
      const res = editingRoom
        ? await apiClient.put(`/rooms/${editingRoom.room_id}`, payload)
        : await apiClient.post('/rooms', payload);
      toast.success(
        res.data?.message || (editingRoom ? '房間與公電分攤設定已更新' : '房間建立成功')
      );
      setModalOpen(false);
      resetForm();
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, editingRoom ? '更新房間設定失敗' : '房間建立失敗'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">房間與公電分攤</h1>
          <p className="text-sm text-slate-500 mt-1">
            建立或修改出租物件與房間費率，並綁定各公用電表之分攤權重比例（總和不得超過 100%）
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
            新增房間
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="載入房間清單中..." />
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={DoorOpen}
          title="尚未建立任何房間"
          description="請先新增您的出租房間與電費單價，建立後即可綁定租賃合約與開始抄表計費。"
          actionLabel="新增第一間房間"
          onAction={openCreateModal}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
            共 <span className="tabular-nums text-slate-900">{rooms.length}</span> 間房源
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">物件與房號</th>
                  <th className="px-5 py-3 font-semibold">狀態</th>
                  <th className="px-5 py-3 font-semibold text-right">每月租金</th>
                  <th className="px-5 py-3 font-semibold text-right">固定水費</th>
                  <th className="px-5 py-3 font-semibold text-right">電費單價</th>
                  <th className="px-5 py-3 font-semibold">公電分攤設定</th>
                  <th className="px-5 py-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rooms.map((r) => (
                  <tr key={r.room_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{r.property_name}</p>
                      <p className="text-xs text-slate-500">房號：{r.room_number}</p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(r.base_rent)}
                    </td>
                    <td className="px-5 py-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(r.water_fee)}
                    </td>
                    <td className="px-5 py-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                      {formatRate(r.electricity_rate)} 元/度
                    </td>
                    <td className="px-5 py-3.5">
                      {Array.isArray(r.shared_meters) && r.shared_meters.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {r.shared_meters.map((sm) => (
                            <span
                              key={sm.shared_meter_id}
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-xs font-medium tabular-nums"
                            >
                              {sm.meter_name}：{formatPercent(sm.split_ratio)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">未綁定公電</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        編輯
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 新增／編輯房間 Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingRoom
                  ? `編輯房間 — ${editingRoom.property_name} ${editingRoom.room_number}`
                  : '新增房間與公電分攤'}
              </h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
              {editingRoom && (
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-start gap-2.5 text-xs text-sky-900">
                  <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <span>
                    修改租金、固定水費、電費單價與公電分攤比例，僅套用於之後新結算的帳單，不影響過去已產出的歷史帳單。
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    物件／棟別名稱 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    required
                    value={form.property_name}
                    onChange={(e) => setForm((p) => ({ ...p, property_name: e.target.value }))}
                    placeholder="例：陽光大廈"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    房號 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    required
                    value={form.room_number}
                    onChange={(e) => setForm((p) => ({ ...p, room_number: e.target.value }))}
                    placeholder="例：301"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    每月基本租金 (元) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.base_rent}
                    onChange={(e) => setForm((p) => ({ ...p, base_rent: e.target.value }))}
                    placeholder="8000"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    每度電價 (1~15 元) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="15"
                    step="0.01"
                    required
                    value={form.electricity_rate}
                    onChange={(e) => setForm((p) => ({ ...p, electricity_rate: e.target.value }))}
                    placeholder="5.00"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    每月固定水費 (元)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.water_fee}
                    onChange={(e) => setForm((p) => ({ ...p, water_fee: e.target.value }))}
                    placeholder="100"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* 房間狀態設定（僅編輯模式顯示；出租中鎖定由合約管理） */}
              {editingRoom && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    房間狀態
                  </label>
                  {editingRoom.status === 'OCCUPIED' ? (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                      <div className="flex items-center gap-2">
                        <StatusBadge status="OCCUPIED" />
                        <span>出租中狀態由有效合約控管，若需轉為空房請至「租賃合約管理」提前解約。</span>
                      </div>
                    </div>
                  ) : (
                    <select
                      value={form.status}
                      onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="VACANT">空房可出租</option>
                      <option value="MAINTENANCE">維修整備中</option>
                    </select>
                  )}
                </div>
              )}

              {/* 公用電表綁定區 */}
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">綁定公用電表與分攤比例</h4>
                    <p className="text-xs text-slate-500">
                      輸入小數比例（例：0.25 代表 25%），同一公電表所有房間總和不可超過 1.0000
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={sharedMeters.length === 0}
                    onClick={addSharedMeterRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    新增公電綁定
                  </button>
                </div>

                {sharedMeters.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    目前尚未建立任何公用電表，如需分攤公電請先至「公用電表管理」新增。
                  </p>
                ) : form.shared_meters.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    未綁定公電（此房間月結時僅計收獨立電費）。
                  </p>
                ) : (
                  <div className="space-y-3">
                    {form.shared_meters.map((row, idx) => {
                      const check = getMeterValidation(row);
                      return (
                        <div
                          key={idx}
                          className={`p-3.5 rounded-xl border ${
                            check.valid
                              ? 'border-slate-200 bg-slate-50/60'
                              : 'border-rose-300 bg-rose-50/50'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                            <div className="sm:col-span-7">
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                公用電表
                              </label>
                              <select
                                value={row.shared_meter_id}
                                onChange={(e) =>
                                  updateSharedMeterRow(idx, 'shared_meter_id', e.target.value)
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              >
                                {sharedMeters.map((sm) => {
                                  const otherUsed = getOtherRoomsRatio(sm.shared_meter_id);
                                  return (
                                    <option key={sm.shared_meter_id} value={sm.shared_meter_id}>
                                      {sm.meter_name}（{editingRoom ? '他房已用 ' : '已用 '}
                                      {formatPercent(otherUsed)}）
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                分攤比例 (0~1)
                              </label>
                              <input
                                type="number"
                                min="0.0001"
                                max="1"
                                step="0.0001"
                                value={row.split_ratio}
                                onChange={(e) =>
                                  updateSharedMeterRow(idx, 'split_ratio', e.target.value)
                                }
                                placeholder="0.25"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => removeSharedMeterRow(idx)}
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                aria-label="移除綁定"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 flex items-center justify-between text-xs tabular-nums">
                            {check.valid ? (
                              <span className="text-slate-500">
                                {editingRoom ? '其他房間 ' : '既有 '}
                                {formatPercent(check.existing)} ＋ 本房{' '}
                                {formatPercent(Number(row.split_ratio))} ＝{' '}
                                <strong className="text-emerald-700">
                                  {formatPercent(check.newTotal)}
                                </strong>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
                                <AlertCircle className="w-3.5 h-3.5" />
                                {check.message}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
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
                  disabled={submitting || hasSharedMeterError}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingRoom ? '儲存變更' : '建立房間'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
