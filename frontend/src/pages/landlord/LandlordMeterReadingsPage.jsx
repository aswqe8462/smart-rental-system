import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Plus,
  X,
  Loader2,
  RefreshCw,
  Image as ImageIcon,
  Upload,
  AlertCircle,
  AlertTriangle,
  Pencil,
  Trash2,
  Lock,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { TableSkeleton } from '../../components/common/SkeletonLoader';
import EmptyState from '../../components/common/EmptyState';
import ImageLightbox from '../../components/common/ImageLightbox';
import ConfirmModal from '../../components/common/ConfirmModal';
import {
  formatDate,
  formatDateTime,
  formatKwh,
  getCurrentBillingMonth,
} from '../../utils/format';
import { BILLING_MONTH_REGEX, validateMeterImageFile } from '../../utils/validators';
import { detectElectricitySpike } from '../../utils/analytics';

function getReadingBounds(roomReadings, targetMonth, excludeReadingId = null) {
  const prevCandidates = roomReadings
    .filter(
      (r) =>
        r.reading_id !== excludeReadingId &&
        (r.billing_month < targetMonth || (r.billing_month === targetMonth && r.is_initial))
    )
    .sort((a, b) => {
      if (b.billing_month !== a.billing_month) {
        return b.billing_month.localeCompare(a.billing_month);
      }
      const tDiff = new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime();
      if (tDiff !== 0) return tDiff;
      return Number(a.is_initial) - Number(b.is_initial);
    });

  const nextCandidates = roomReadings
    .filter(
      (r) =>
        r.reading_id !== excludeReadingId && !r.is_initial && r.billing_month > targetMonth
    )
    .sort((a, b) => a.billing_month.localeCompare(b.billing_month));

  return {
    prevReading: prevCandidates[0] || null,
    nextReading: nextCandidates[0] || null,
  };
}

export default function LandlordMeterReadingsPage() {
  const toast = useToast();
  const [readings, setReadings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ room_id: '', billing_month: '' });
  const [lightbox, setLightbox] = useState(null);

  // 代抄 Modal 狀態
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [form, setForm] = useState({
    room_id: '',
    billing_month: getCurrentBillingMonth(),
    current_reading: '',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [selectedRoomAllReadings, setSelectedRoomAllReadings] = useState([]);

  // 編輯未出帳抄表 Modal 狀態
  const [editTarget, setEditTarget] = useState(null);
  const [editReadingValue, setEditReadingValue] = useState('');
  const [editPhotoFile, setEditPhotoFile] = useState(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState('');
  const [editRoomReadings, setEditRoomReadings] = useState([]);
  const [updating, setUpdating] = useState(false);

  // 刪除未出帳抄表確認 Modal 狀態
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.room_id) params.room_id = filters.room_id;
      if (filters.billing_month) params.billing_month = filters.billing_month;

      const [readingsRes, roomsRes, contractsRes] = await Promise.all([
        apiClient.get('/meter-readings', { params }),
        apiClient.get('/rooms'),
        apiClient.get('/contracts'),
      ]);
      setReadings(readingsRes.data?.data?.readings || []);
      setRooms(roomsRes.data?.data?.rooms || []);
      setContracts(contractsRes.data?.data?.contracts || []);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入電表抄表紀錄'));
    } finally {
      setLoading(false);
    }
  }, [filters.room_id, filters.billing_month, toast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  useEffect(() => {
    return () => {
      if (editPhotoPreview) URL.revokeObjectURL(editPhotoPreview);
    };
  }, [editPhotoPreview]);

  useEffect(() => {
    if (!modalOpen || !form.room_id) {
      setSelectedRoomAllReadings([]);
      return;
    }
    let active = true;
    apiClient
      .get('/meter-readings', { params: { room_id: form.room_id } })
      .then((res) => {
        if (!active) return;
        setSelectedRoomAllReadings(res.data?.data?.readings || []);
      })
      .catch(() => {
        if (active) setSelectedRoomAllReadings([]);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, form.room_id]);

  useEffect(() => {
    if (!editTarget) {
      setEditRoomReadings([]);
      return;
    }
    let active = true;
    apiClient
      .get('/meter-readings', { params: { room_id: editTarget.room_id } })
      .then((res) => {
        if (!active) return;
        setEditRoomReadings(res.data?.data?.readings || []);
      })
      .catch(() => {
        if (active) setEditRoomReadings([]);
      });
    return () => {
      active = false;
    };
  }, [editTarget]);

  const selectedRoomActiveContract = useMemo(
    () => contracts.find((c) => c.room_id === form.room_id && c.status === 'ACTIVE') || null,
    [contracts, form.room_id]
  );

  const contractStartYm = selectedRoomActiveContract
    ? formatDate(selectedRoomActiveContract.start_date).slice(0, 7)
    : '';
  const contractEndYm = selectedRoomActiveContract
    ? formatDate(selectedRoomActiveContract.end_date).slice(0, 7)
    : '';
  const isMonthOutOfContract =
    Boolean(selectedRoomActiveContract) &&
    BILLING_MONTH_REGEX.test(form.billing_month) &&
    (form.billing_month < contractStartYm || form.billing_month > contractEndYm);

  const proxyBounds = useMemo(
    () =>
      BILLING_MONTH_REGEX.test(form.billing_month)
        ? getReadingBounds(selectedRoomAllReadings, form.billing_month, null)
        : { prevReading: null, nextReading: null },
    [selectedRoomAllReadings, form.billing_month]
  );

  const openProxyModal = () => {
    setForm({
      room_id: rooms[0]?.room_id || '',
      billing_month: getCurrentBillingMonth(),
      current_reading: '',
    });
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview('');
    setDragActive(false);
    setModalOpen(true);
  };

  const applyPhotoFile = (file) => {
    if (!file) return;
    const errMsg = validateMeterImageFile(file);
    if (errMsg) {
      toast.error(errMsg);
      return;
    }
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    applyPhotoFile(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) applyPhotoFile(file);
  };

  const prevVal = proxyBounds.prevReading ? Number(proxyBounds.prevReading.reading_value) : null;
  const nextVal = proxyBounds.nextReading ? Number(proxyBounds.nextReading.reading_value) : null;
  const inputVal = form.current_reading !== '' ? Number(form.current_reading) : null;
  const isRollback =
    prevVal !== null && inputVal !== null && Number.isFinite(inputVal) && inputVal < prevVal;
  const isOverNext =
    nextVal !== null && inputVal !== null && Number.isFinite(inputVal) && inputVal > nextVal;
  const estimatedKwh = useMemo(() => {
    if (prevVal === null || inputVal === null || !Number.isFinite(inputVal) || inputVal < prevVal) {
      return null;
    }
    return (Math.round(inputVal * 10) - Math.round(prevVal * 10)) / 10;
  }, [prevVal, inputVal]);

  const spikeWarning = useMemo(
    () => detectElectricitySpike(selectedRoomAllReadings, estimatedKwh),
    [selectedRoomAllReadings, estimatedKwh]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.room_id) {
      toast.error('請選擇房間');
      return;
    }
    if (!BILLING_MONTH_REGEX.test(form.billing_month)) {
      toast.error('計費月份格式須為 YYYY-MM');
      return;
    }
    if (isMonthOutOfContract) {
      toast.error(`計費月份須落在該房有效合約期間 (${contractStartYm} ~ ${contractEndYm}) 內`);
      return;
    }
    if (
      form.current_reading === '' ||
      !Number.isFinite(Number(form.current_reading)) ||
      Number(form.current_reading) < 0
    ) {
      toast.error('請輸入有效的電表讀數');
      return;
    }
    if (isRollback) {
      toast.error(`本期電表度數不可小於上期度數 (${formatKwh(prevVal)} 度)`);
      return;
    }
    if (isOverNext) {
      toast.error(`本期電表度數不可大於後續月份度數 (${formatKwh(nextVal)} 度)`);
      return;
    }
    const fileErr = validateMeterImageFile(photoFile);
    if (fileErr) {
      toast.error(fileErr);
      return;
    }

    const fd = new FormData();
    fd.append('room_id', form.room_id);
    fd.append('billing_month', form.billing_month);
    fd.append('current_reading', String(form.current_reading));
    fd.append('meter_photo', photoFile);

    setSubmitting(true);
    try {
      const res = await apiClient.post('/meter-readings', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(res.data?.message || '抄表度數與照片上傳成功');
      setModalOpen(false);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '上傳抄表紀錄失敗'));
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (record) => {
    if (editPhotoPreview) URL.revokeObjectURL(editPhotoPreview);
    setEditTarget(record);
    setEditReadingValue(String(Number(record.reading_value)));
    setEditPhotoFile(null);
    setEditPhotoPreview('');
  };

  const closeEditModal = () => {
    if (updating) return;
    if (editPhotoPreview) URL.revokeObjectURL(editPhotoPreview);
    setEditTarget(null);
    setEditReadingValue('');
    setEditPhotoFile(null);
    setEditPhotoPreview('');
  };

  const handleEditFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const errMsg = validateMeterImageFile(file);
    if (errMsg) {
      toast.error(errMsg);
      e.target.value = '';
      return;
    }
    if (editPhotoPreview) URL.revokeObjectURL(editPhotoPreview);
    setEditPhotoFile(file);
    setEditPhotoPreview(URL.createObjectURL(file));
  };

  const editBounds = useMemo(
    () =>
      editTarget
        ? getReadingBounds(editRoomReadings, editTarget.billing_month, editTarget.reading_id)
        : { prevReading: null, nextReading: null },
    [editTarget, editRoomReadings]
  );

  const editPrevVal = editBounds.prevReading ? Number(editBounds.prevReading.reading_value) : null;
  const editNextVal = editBounds.nextReading ? Number(editBounds.nextReading.reading_value) : null;
  const editInputVal = editReadingValue !== '' ? Number(editReadingValue) : null;
  const isEditRollback =
    editPrevVal !== null &&
    editInputVal !== null &&
    Number.isFinite(editInputVal) &&
    editInputVal < editPrevVal;
  const isEditOverNext =
    editNextVal !== null &&
    editInputVal !== null &&
    Number.isFinite(editInputVal) &&
    editInputVal > editNextVal;

  const handleUpdateSubmit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    if (editReadingValue === '' || !Number.isFinite(editInputVal) || editInputVal < 0) {
      toast.error('請輸入大於或等於 0 的電表讀數');
      return;
    }
    if (isEditRollback) {
      toast.error(`電表度數不可小於上期度數 (${formatKwh(editPrevVal)} 度)`);
      return;
    }
    if (isEditOverNext) {
      toast.error(`電表度數不可大於後續月份度數 (${formatKwh(editNextVal)} 度)`);
      return;
    }

    const fd = new FormData();
    fd.append('current_reading', String(editReadingValue));
    if (editPhotoFile) {
      fd.append('meter_photo', editPhotoFile);
    }

    setUpdating(true);
    try {
      const res = await apiClient.put(`/meter-readings/${editTarget.reading_id}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(res.data?.message || '抄表紀錄已更新');
      closeEditModal();
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '修改抄表紀錄失敗'));
    } finally {
      setUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiClient.delete(`/meter-readings/${deleteTarget.reading_id}`);
      toast.success(res.data?.message || '已刪除抄表紀錄');
      setDeleteTarget(null);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '刪除抄表紀錄失敗'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            抄表紀錄與代抄上傳
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            檢視所有房間歷史抄表度數與照片佐證，支援拖曳上傳代抄及未出帳紀錄編修
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={fetchAll} className="arch-btn-secondary">
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <button type="button" onClick={openProxyModal} className="arch-btn-primary">
            <Plus className="w-4 h-4" />
            房東代抄上傳
          </button>
        </div>
      </div>

      {/* 篩選列 */}
      <div className="arch-card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={filters.room_id}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, room_id: e.target.value }));
            }}
            className="arch-input py-2"
          >
            <option value="">全部房間</option>
            {rooms.map((r) => (
              <option key={r.room_id} value={r.room_id}>
                {r.property_name} - {r.room_number}
              </option>
            ))}
          </select>

          <input
            type="month"
            value={filters.billing_month}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, billing_month: e.target.value }));
            }}
            className="arch-input py-2 font-mono tabular-nums"
          />

          <button
            type="button"
            onClick={() => {
              if (filters.room_id || filters.billing_month) {
                setLoading(true);
                setFilters({ room_id: '', billing_month: '' });
              }
            }}
            className="arch-btn-secondary py-2"
          >
            清除篩選
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : readings.length === 0 ? (
        <EmptyState
          icon={Camera}
          title="查無抄表紀錄"
          description="建立租約時會自動寫入期初電表基準度數，您也可以點擊上方按鈕進行房東代抄上傳。"
          actionLabel="立即代抄上傳"
          onAction={openProxyModal}
        />
      ) : (
        <div className="arch-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-sub text-ink-muted text-xs uppercase border-b border-line">
                <tr>
                  <th className="px-5 py-3 font-semibold">房間</th>
                  <th className="px-5 py-3 font-semibold">計費月份</th>
                  <th className="px-5 py-3 font-semibold">類型</th>
                  <th className="px-5 py-3 font-semibold text-right">電表度數</th>
                  <th className="px-5 py-3 font-semibold">登錄者與時間</th>
                  <th className="px-5 py-3 font-semibold text-right">照片佐證</th>
                  <th className="px-5 py-3 font-semibold text-right">狀態 / 操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {readings.map((item) => (
                  <tr key={item.reading_id} className="hover:bg-surface-sub/60 transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="font-bold text-ink">
                        {item.property_name} {item.room_number}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono font-semibold text-ink tabular-nums whitespace-nowrap">
                      {item.billing_month}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {item.is_initial ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-surface-sub text-ink-muted border border-line-strong">
                          起租期初基準
                        </span>
                      ) : (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-pine-50 text-pine-700 border border-pine-200">
                          月度正式抄表
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-bold text-ink tabular-nums whitespace-nowrap">
                      {formatKwh(item.reading_value)} 度
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-ink text-xs font-semibold">{item.recorded_by_name}</p>
                      <p className="text-ink-subtle text-xs font-mono tabular-nums">
                        {formatDateTime(item.recorded_at)}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {item.photo_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              url: item.photo_url,
                              caption: `${item.property_name} ${item.room_number}｜${item.billing_month} 電表讀數 ${formatKwh(
                                item.reading_value
                              )} 度`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pine-50 text-pine-700 border border-pine-200 text-xs font-semibold hover:bg-pine-100 transition-colors"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          查看照片
                        </button>
                      ) : (
                        <span className="text-xs text-ink-subtle">無照片</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {item.is_initial ? (
                        <span className="text-xs text-ink-subtle">期初基準</span>
                      ) : item.is_billed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-surface-sub text-ink-muted border border-line-strong">
                          <Lock className="w-3 h-3" />
                          已出帳鎖定
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-pine-200 bg-pine-50 text-pine-700 text-xs font-semibold hover:bg-pine-100"
                          >
                            <Pencil className="w-3 h-3" />
                            修改
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-status-dangerBorder bg-status-dangerBg text-status-dangerText text-xs font-semibold hover:opacity-85"
                          >
                            <Trash2 className="w-3 h-3" />
                            刪除
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 房東代抄上傳 Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-ink/45 backdrop-blur-[2px]"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-surface rounded-2xl border border-line shadow-panel overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-line bg-surface-sub flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">房東代抄上傳電表讀數</h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-ink-muted hover:text-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    選擇房間 <span className="text-status-dangerText">*</span>
                  </label>
                  <select
                    value={form.room_id}
                    onChange={(e) => setForm((p) => ({ ...p, room_id: e.target.value }))}
                    className="arch-input py-2"
                  >
                    {rooms.map((r) => (
                      <option key={r.room_id} value={r.room_id}>
                        {r.property_name} - {r.room_number}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    計費月份 <span className="text-status-dangerText">*</span>
                  </label>
                  <input
                    type="month"
                    required
                    min={contractStartYm || undefined}
                    max={contractEndYm || undefined}
                    value={form.billing_month}
                    onChange={(e) => setForm((p) => ({ ...p, billing_month: e.target.value }))}
                    className={`arch-input py-2 font-mono tabular-nums ${
                      isMonthOutOfContract ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                    }`}
                  />
                </div>
              </div>

              {selectedRoomActiveContract && (
                <div className="p-3 rounded-xl bg-pine-50 border border-pine-200 text-xs text-pine-800 font-mono tabular-nums">
                  有效合約期間：<strong>{contractStartYm} ～ {contractEndYm}</strong>（承租人：
                  {selectedRoomActiveContract.tenant_name}）
                  {isMonthOutOfContract && (
                    <p className="mt-1 text-status-dangerText font-sans font-semibold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      選定月份超出有效合約期間，請重新選擇。
                    </p>
                  )}
                </div>
              )}

              {proxyBounds.prevReading && (
                <div className="p-3 rounded-xl bg-surface-sub border border-line flex items-center justify-between text-xs">
                  <span className="text-ink-muted">
                    上期基準度數（{proxyBounds.prevReading.billing_month}
                    {proxyBounds.prevReading.is_initial ? ' 期初' : ''}）
                  </span>
                  <span className="font-mono font-bold text-ink text-sm tabular-nums">
                    {formatKwh(proxyBounds.prevReading.reading_value)} 度
                  </span>
                </div>
              )}

              {proxyBounds.nextReading && (
                <div className="p-3 rounded-xl bg-status-warnBg border border-status-warnBorder flex items-center justify-between text-xs">
                  <span className="text-status-warnText">
                    後續月份已抄表度數（{proxyBounds.nextReading.billing_month}）
                  </span>
                  <span className="font-mono font-bold text-status-warnText text-sm tabular-nums">
                    須 ≤ {formatKwh(proxyBounds.nextReading.reading_value)} 度
                  </span>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  本期電表讀數 (度) <span className="text-status-dangerText">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  required
                  value={form.current_reading}
                  onChange={(e) => setForm((p) => ({ ...p, current_reading: e.target.value }))}
                  placeholder="例：1350.5"
                  className={`arch-input font-mono tabular-nums ${
                    isRollback || isOverNext ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                  }`}
                />
                {isRollback && (
                  <p className="mt-1.5 text-xs text-status-dangerText flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5" />
                    本期電表度數不可小於上期度數 ({formatKwh(prevVal)} 度)
                  </p>
                )}
                {isOverNext && (
                  <p className="mt-1.5 text-xs text-status-dangerText flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5" />
                    本期電表度數不可大於後續月份度數 ({formatKwh(nextVal)} 度)
                  </p>
                )}
                {estimatedKwh !== null && !isOverNext && (
                  <p className="mt-1.5 text-xs text-status-paidText font-semibold font-mono tabular-nums">
                    試算本期獨立用電度數：{formatKwh(estimatedKwh)} 度
                  </p>
                )}
                {spikeWarning && !isRollback && !isOverNext && (
                  <div className="mt-2 p-3 rounded-xl bg-status-warnBg border border-status-warnBorder flex items-start gap-2 text-xs text-status-warnText">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      友善防呆提醒：本次用電量較歷史月均（{formatKwh(spikeWarning.averageKwh)} 度）高出約{' '}
                      <strong>{spikeWarning.ratioPercent}%</strong>，請確認是否多輸入一位數字或漏打小數點。
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  電表照片 (JPG / PNG，≤ 5 MB) <span className="text-status-dangerText">*</span>
                </label>
                <label
                  onDragEnter={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                  }}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center w-full border-2 border-dashed rounded-2xl p-5 cursor-pointer transition-colors ${
                    dragActive
                      ? 'border-pine-700 bg-pine-50/70'
                      : 'border-line-strong hover:border-pine-500 hover:bg-surface-sub'
                  }`}
                >
                  {photoPreview ? (
                    <div className="space-y-2 text-center">
                      <img
                        src={photoPreview}
                        alt="預覽電表照片"
                        className="max-h-40 rounded-xl mx-auto object-contain border border-line"
                      />
                      <p className="text-xs text-ink-muted">
                        {photoFile?.name}（點擊或拖曳新照片可替換）
                      </p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <Upload className="w-7 h-7 text-pine-700 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-ink">
                        點擊選擇或直接拖曳電表照片至此
                      </p>
                      <p className="text-xs text-ink-subtle mt-0.5">支援 JPG、PNG，上限 5 MB</p>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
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
                  disabled={
                    submitting ||
                    isRollback ||
                    isOverNext ||
                    isMonthOutOfContract ||
                    rooms.length === 0
                  }
                  className="arch-btn-primary py-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  上傳抄表紀錄
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 編輯尚未出帳抄表 Modal */}
      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-ink/45 backdrop-blur-[2px]"
          onClick={closeEditModal}
        >
          <div
            className="w-full max-w-lg bg-surface rounded-2xl border border-line shadow-panel overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-line bg-surface-sub flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">
                修改抄表紀錄 — {editTarget.property_name} {editTarget.room_number}（
                {editTarget.billing_month}）
              </h3>
              <button
                type="button"
                disabled={updating}
                onClick={closeEditModal}
                className="p-1 rounded-lg text-ink-muted hover:text-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateSubmit} className="p-6 overflow-y-auto space-y-4">
              {editBounds.prevReading && (
                <div className="p-3 rounded-xl bg-surface-sub border border-line flex items-center justify-between text-xs">
                  <span className="text-ink-muted">
                    上期基準度數（{editBounds.prevReading.billing_month}
                    {editBounds.prevReading.is_initial ? ' 期初' : ''}）
                  </span>
                  <span className="font-mono font-bold text-ink text-sm tabular-nums">
                    {formatKwh(editBounds.prevReading.reading_value)} 度
                  </span>
                </div>
              )}

              {editBounds.nextReading && (
                <div className="p-3 rounded-xl bg-status-warnBg border border-status-warnBorder flex items-center justify-between text-xs">
                  <span className="text-status-warnText">
                    後續月份已抄表度數（{editBounds.nextReading.billing_month}）
                  </span>
                  <span className="font-mono font-bold text-status-warnText text-sm tabular-nums">
                    須 ≤ {formatKwh(editBounds.nextReading.reading_value)} 度
                  </span>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  電表度數 (度) <span className="text-status-dangerText">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  required
                  value={editReadingValue}
                  onChange={(e) => setEditReadingValue(e.target.value)}
                  className={`arch-input font-mono tabular-nums ${
                    isEditRollback || isEditOverNext
                      ? 'border-status-dangerText bg-status-dangerBg/30'
                      : ''
                  }`}
                />
                {isEditRollback && (
                  <p className="mt-1.5 text-xs text-status-dangerText flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    電表度數不可小於上期度數 ({formatKwh(editPrevVal)} 度)
                  </p>
                )}
                {isEditOverNext && (
                  <p className="mt-1.5 text-xs text-status-dangerText flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    電表度數不可大於後續月份度數 ({formatKwh(editNextVal)} 度)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  更換電表照片（選填，不重傳則保留原照片）
                </label>
                <label className="flex flex-col items-center justify-center w-full border-2 border-dashed border-line-strong rounded-2xl p-5 cursor-pointer hover:border-pine-500 hover:bg-surface-sub transition-colors">
                  {editPhotoPreview ? (
                    <div className="space-y-2 text-center">
                      <img
                        src={editPhotoPreview}
                        alt="新電表照片預覽"
                        className="max-h-40 rounded-xl mx-auto object-contain border border-line"
                      />
                      <p className="text-xs text-pine-700 font-semibold">
                        將替換為新照片：{editPhotoFile?.name}
                      </p>
                    </div>
                  ) : editTarget.photo_url ? (
                    <div className="space-y-2 text-center">
                      <img
                        src={editTarget.photo_url}
                        alt="原電表照片"
                        className="max-h-36 rounded-xl mx-auto object-contain border border-line"
                      />
                      <p className="text-xs text-ink-muted">目前保留原照片（點擊可選擇新照片取代）</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <Upload className="w-7 h-7 text-pine-700 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-ink">點擊上傳電表照片</p>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleEditFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="pt-4 border-t border-line flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={updating}
                  onClick={closeEditModal}
                  className="arch-btn-secondary py-2"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={updating || isEditRollback || isEditOverNext}
                  className="arch-btn-primary py-2"
                >
                  {updating && <Loader2 className="w-4 h-4 animate-spin" />}
                  儲存修改
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="刪除未出帳抄表紀錄"
        description={
          deleteTarget
            ? `確定要刪除「${deleteTarget.property_name} ${deleteTarget.room_number}」在 ${deleteTarget.billing_month} 的抄表紀錄（${formatKwh(
                deleteTarget.reading_value
              )} 度）與照片嗎？`
            : ''
        }
        confirmText="確認刪除"
        variant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => !deleting && setDeleteTarget(null)}
      />

      <ImageLightbox
        imageUrl={lightbox?.url}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
