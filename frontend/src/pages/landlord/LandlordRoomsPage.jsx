import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  LayoutGrid,
  Table as TableIcon,
  Building2,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { CardGridSkeleton, TableSkeleton } from '../../components/common/SkeletonLoader';
import EmptyState from '../../components/common/EmptyState';
import StatusBadge from '../../components/common/StatusBadge';
import { formatCurrency, formatPercent, formatRate } from '../../utils/format';

export default function LandlordRoomsPage() {
  const toast = useToast();
  const [rooms, setRooms] = useState([]);
  const [sharedMeters, setSharedMeters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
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

  // 依物件棟別分組，供建築房態卡片視圖使用
  const groupedByProperty = useMemo(() => {
    const map = new Map();
    for (const r of rooms) {
      const key = r.property_name || '未命名物件';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    }
    return Array.from(map.entries());
  }, [rooms]);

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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            房間與公電分攤
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            依物件管理出租房源費率與公用電表分攤權重（同一公電表總和不得超過 100%）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 卡片 / 表格視圖切換器 */}
          <div className="inline-flex p-1 rounded-xl border border-line bg-surface shadow-card">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'grid'
                  ? 'bg-pine-700 text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              房態卡片
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'table'
                  ? 'bg-pine-700 text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              列表檢視
            </button>
          </div>

          <button type="button" onClick={fetchAll} className="arch-btn-secondary">
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <button type="button" onClick={openCreateModal} className="arch-btn-primary">
            <Plus className="w-4 h-4" />
            新增房間
          </button>
        </div>
      </div>

      {loading ? (
        viewMode === 'grid' ? (
          <CardGridSkeleton count={3} />
        ) : (
          <TableSkeleton rows={4} />
        )
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={DoorOpen}
          title="尚未建立任何房間"
          description="請先新增您的出租房間與電費單價，建立後即可綁定租賃合約與開始抄表計費。"
          actionLabel="新增第一間房間"
          onAction={openCreateModal}
        />
      ) : viewMode === 'grid' ? (
        /* 視覺化建築房態卡片視圖（依物件棟別分組） */
        <div className="space-y-6">
          {groupedByProperty.map(([propertyName, propRooms]) => (
            <section key={propertyName} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-pine-50 text-pine-700 flex items-center justify-center">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-bold text-ink">{propertyName}</h2>
                </div>
                <span className="text-xs font-mono text-ink-muted tabular-nums">
                  共 {propRooms.length} 間・出租{' '}
                  {propRooms.filter((r) => r.status === 'OCCUPIED').length} 間
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {propRooms.map((r) => (
                  <div
                    key={r.room_id}
                    className="arch-card-hover p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-pine-700 text-canvas flex items-center justify-center font-mono font-bold text-base shrink-0 shadow-sm">
                          {r.room_number}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-ink truncate">
                            {r.property_name}・{r.room_number} 號房
                          </p>
                          <div className="mt-1">
                            <StatusBadge status={r.status} />
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface-sub text-pine-700 text-xs font-semibold hover:bg-pine-50 hover:border-pine-200 transition-colors shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        編輯
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-surface-sub border border-line">
                        <span className="text-ink-muted block">月租</span>
                        <span className="font-mono font-bold text-ink tabular-nums mt-0.5 block">
                          {formatCurrency(r.base_rent)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-surface-sub border border-line">
                        <span className="text-ink-muted block">電價</span>
                        <span className="font-mono font-bold text-terracotta-600 tabular-nums mt-0.5 block">
                          {formatRate(r.electricity_rate)} 元
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-surface-sub border border-line">
                        <span className="text-ink-muted block">固定水費</span>
                        <span className="font-mono font-bold text-ink tabular-nums mt-0.5 block">
                          {formatCurrency(r.water_fee)}
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-line">
                      <p className="text-[11px] font-semibold text-ink-muted mb-1.5">公電分攤綁定</p>
                      {Array.isArray(r.shared_meters) && r.shared_meters.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {r.shared_meters.map((sm) => (
                            <span
                              key={sm.shared_meter_id}
                              className="inline-flex items-center px-2.5 py-1 rounded-lg bg-pine-50 text-pine-800 border border-pine-100 text-xs font-medium font-mono tabular-nums"
                            >
                              {sm.meter_name}：{formatPercent(sm.split_ratio)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-ink-subtle">未綁定公電表</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* 列表表格檢視 */
        <div className="arch-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line bg-surface-sub text-xs font-semibold text-ink-muted">
            共 <span className="font-mono tabular-nums text-ink">{rooms.length}</span> 間房源
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-sub text-ink-muted text-xs uppercase border-b border-line">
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
              <tbody className="divide-y divide-line">
                {rooms.map((r) => (
                  <tr key={r.room_id} className="hover:bg-surface-sub/60 transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-bold text-ink">{r.property_name}</p>
                      <p className="text-xs text-ink-muted font-mono">房號：{r.room_number}</p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-bold text-ink tabular-nums whitespace-nowrap">
                      {formatCurrency(r.base_rent)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-ink-muted tabular-nums whitespace-nowrap">
                      {formatCurrency(r.water_fee)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-ink tabular-nums whitespace-nowrap">
                      {formatRate(r.electricity_rate)} 元/度
                    </td>
                    <td className="px-5 py-3.5">
                      {Array.isArray(r.shared_meters) && r.shared_meters.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {r.shared_meters.map((sm) => (
                            <span
                              key={sm.shared_meter_id}
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-pine-50 text-pine-800 border border-pine-100 text-xs font-mono tabular-nums"
                            >
                              {sm.meter_name}：{formatPercent(sm.split_ratio)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-ink-subtle">未綁定公電</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-pine-200 bg-pine-50 text-pine-700 text-xs font-semibold hover:bg-pine-100 transition-colors"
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
          className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-ink/45 backdrop-blur-[2px]"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-surface rounded-2xl border border-line shadow-panel overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-line bg-surface-sub flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">
                {editingRoom
                  ? `編輯房間 — ${editingRoom.property_name} ${editingRoom.room_number}`
                  : '新增房間與公電分攤'}
              </h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-ink-muted hover:text-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
              {editingRoom && (
                <div className="p-3.5 rounded-xl bg-status-infoBg border border-status-infoBorder flex items-start gap-2.5 text-xs text-status-infoText">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    修改租金、固定水費、電費單價與公電分攤比例，僅套用於之後新結算的帳單，不影響過去已產出的歷史帳單。
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    物件／棟別名稱 <span className="text-status-dangerText">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    required
                    value={form.property_name}
                    onChange={(e) => setForm((p) => ({ ...p, property_name: e.target.value }))}
                    placeholder="例：陽光學苑"
                    className="arch-input"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    房號 <span className="text-status-dangerText">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    required
                    value={form.room_number}
                    onChange={(e) => setForm((p) => ({ ...p, room_number: e.target.value }))}
                    placeholder="例：301"
                    className="arch-input font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    每月基本租金 (元) <span className="text-status-dangerText">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.base_rent}
                    onChange={(e) => setForm((p) => ({ ...p, base_rent: e.target.value }))}
                    placeholder="8000"
                    className="arch-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    每度電價 (1~15 元) <span className="text-status-dangerText">*</span>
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
                    className="arch-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    每月固定水費 (元)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.water_fee}
                    onChange={(e) => setForm((p) => ({ ...p, water_fee: e.target.value }))}
                    placeholder="100"
                    className="arch-input font-mono tabular-nums"
                  />
                </div>
              </div>

              {editingRoom && (
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">房間狀態</label>
                  {editingRoom.status === 'OCCUPIED' ? (
                    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-sub px-3.5 py-2.5 text-xs text-ink-muted">
                      <StatusBadge status="OCCUPIED" />
                      <span>出租中狀態由有效合約控管，若需轉為空房請至「租賃合約管理」提前解約。</span>
                    </div>
                  ) : (
                    <select
                      value={form.status}
                      onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                      className="arch-input"
                    >
                      <option value="VACANT">空房可出租</option>
                      <option value="MAINTENANCE">維修整備中</option>
                    </select>
                  )}
                </div>
              )}

              {/* 公用電表綁定區 */}
              <div className="pt-3 border-t border-line space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-ink">綁定公用電表與分攤比例</h4>
                    <p className="text-xs text-ink-muted">
                      輸入小數比例（例：0.25 代表 25%），同一公電表總和不可超過 1.0000
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={sharedMeters.length === 0}
                    onClick={addSharedMeterRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-pine-50 text-pine-700 border border-pine-200 text-xs font-semibold hover:bg-pine-100 disabled:opacity-40 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    新增綁定
                  </button>
                </div>

                {sharedMeters.length === 0 ? (
                  <p className="text-xs text-ink-muted bg-surface-sub border border-line rounded-xl p-3">
                    目前尚未建立任何公用電表，如需分攤公電請先至「公用電表管理」新增。
                  </p>
                ) : form.shared_meters.length === 0 ? (
                  <p className="text-xs text-ink-muted bg-surface-sub border border-line rounded-xl p-3">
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
                              ? 'border-line bg-surface-sub'
                              : 'border-status-dangerBorder bg-status-dangerBg/50'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                            <div className="sm:col-span-7">
                              <label className="block text-xs font-semibold text-ink-muted mb-1">
                                公用電表
                              </label>
                              <select
                                value={row.shared_meter_id}
                                onChange={(e) =>
                                  updateSharedMeterRow(idx, 'shared_meter_id', e.target.value)
                                }
                                className="arch-input py-2"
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
                              <label className="block text-xs font-semibold text-ink-muted mb-1">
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
                                className="arch-input py-2 font-mono tabular-nums"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => removeSharedMeterRow(idx)}
                                className="p-2 rounded-lg text-ink-subtle hover:text-status-dangerText hover:bg-status-dangerBg"
                                aria-label="移除綁定"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums">
                            {check.valid ? (
                              <span className="text-ink-muted">
                                {editingRoom ? '其他房間 ' : '既有 '}
                                {formatPercent(check.existing)} ＋ 本房{' '}
                                {formatPercent(Number(row.split_ratio))} ＝{' '}
                                <strong className="text-status-paidText">
                                  {formatPercent(check.newTotal)}
                                </strong>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-status-dangerText font-semibold">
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

              <div className="pt-4 border-t border-line flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="arch-btn-secondary py-2"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting || hasSharedMeterError}
                  className="arch-btn-primary py-2"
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
