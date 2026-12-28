import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Zap,
  Upload,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Image as ImageIcon,
  RefreshCw,
  Home,
  X,
  Calendar,
  Pencil,
  Trash2,
  Lock,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { TableSkeleton } from '../../components/common/SkeletonLoader';
import EmptyState from '../../components/common/EmptyState';
import ImageLightbox from '../../components/common/ImageLightbox';
import ConfirmModal from '../../components/common/ConfirmModal';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatKwh,
  formatRate,
  getCurrentBillingMonth,
} from '../../utils/format';
import { validateMeterImageFile } from '../../utils/validators';
import { detectElectricitySpike } from '../../utils/analytics';

function getPrevReadingForMonth(roomReadings, targetMonth, excludeReadingId = null) {
  const candidates = roomReadings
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
  return candidates[0] || null;
}

export default function TenantMeterReadingPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [contracts, setContracts] = useState([]);
  const [readings, setReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  const currentBillingMonth = getCurrentBillingMonth();

  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [currentReading, setCurrentReading] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');

  const [editTarget, setEditTarget] = useState(null);
  const [editReadingValue, setEditReadingValue] = useState('');
  const [editPhotoFile, setEditPhotoFile] = useState(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState('');
  const [updating, setUpdating] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, rRes] = await Promise.all([
        apiClient.get('/contracts'),
        apiClient.get('/meter-readings'),
      ]);
      const cList = cRes.data?.data?.contracts || [];
      setContracts(cList);
      setReadings(rRes.data?.data?.readings || []);

      const active = cList.find((c) => c.status === 'ACTIVE');
      if (active) {
        setSelectedRoomId((prev) => prev || active.room_id);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入電表與合約資訊'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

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

  const activeContracts = useMemo(
    () => contracts.filter((c) => c.status === 'ACTIVE'),
    [contracts]
  );

  const currentContract = useMemo(
    () =>
      activeContracts.find((c) => c.room_id === selectedRoomId) || activeContracts[0] || null,
    [activeContracts, selectedRoomId]
  );

  const contractStartYm = currentContract ? formatDate(currentContract.start_date).slice(0, 7) : '';
  const contractEndYm = currentContract ? formatDate(currentContract.end_date).slice(0, 7) : '';
  const isCurrentMonthWithinContract =
    Boolean(currentContract) &&
    currentBillingMonth >= contractStartYm &&
    currentBillingMonth <= contractEndYm;

  const currentRoomReadings = useMemo(() => {
    if (!currentContract) return [];
    return readings.filter((r) => r.room_id === currentContract.room_id);
  }, [currentContract, readings]);

  const currentMonthReading = useMemo(
    () =>
      currentRoomReadings.find((r) => r.billing_month === currentBillingMonth && !r.is_initial) ||
      null,
    [currentRoomReadings, currentBillingMonth]
  );

  const prevBaselineReading = useMemo(
    () => getPrevReadingForMonth(currentRoomReadings, currentBillingMonth, null),
    [currentRoomReadings, currentBillingMonth]
  );

  const prevVal = prevBaselineReading ? Number(prevBaselineReading.reading_value) : null;
  const inputVal = currentReading !== '' ? Number(currentReading) : null;
  const isRollback =
    prevVal !== null && inputVal !== null && Number.isFinite(inputVal) && inputVal < prevVal;

  const estimatedUsage = useMemo(() => {
    if (prevVal === null || inputVal === null || !Number.isFinite(inputVal) || inputVal < prevVal) {
      return null;
    }
    const diffX10 = Math.round(inputVal * 10) - Math.round(prevVal * 10);
    const kwh = diffX10 / 10;
    const rate = Number(currentContract?.electricity_rate || 0);
    const estCost = Math.floor((diffX10 * Math.round(rate * 100) + 500) / 1000);
    return { kwh, estCost, rate };
  }, [prevVal, inputVal, currentContract]);

  const spikeWarning = useMemo(
    () => detectElectricitySpike(currentRoomReadings, estimatedUsage?.kwh ?? null),
    [currentRoomReadings, estimatedUsage]
  );

  const canTenantManageReading = useCallback(
    (r) => {
      if (!r || !currentContract) return false;
      return (
        !r.is_initial &&
        !r.is_billed &&
        r.room_id === currentContract.room_id &&
        r.billing_month === currentBillingMonth &&
        r.recorded_by === user?.user_id
      );
    },
    [currentContract, currentBillingMonth, user?.user_id]
  );

  const applyPhotoFile = (file) => {
    if (!file) return;
    const err = validateMeterImageFile(file);
    if (err) {
      toast.error(err);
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

  const clearPhoto = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!currentContract) {
      toast.error('目前無有效租約，無法上傳抄表讀數');
      return;
    }
    if (!isCurrentMonthWithinContract) {
      toast.error(
        `本月 (${currentBillingMonth}) 不在有效合約期間 (${contractStartYm} ~ ${contractEndYm}) 內`
      );
      return;
    }
    if (
      currentReading === '' ||
      !Number.isFinite(Number(currentReading)) ||
      Number(currentReading) < 0
    ) {
      toast.error('請輸入大於或等於 0 的本期電表讀數');
      return;
    }
    if (isRollback) {
      toast.error(`本期電表度數不可小於上期度數 (${formatKwh(prevVal)} 度)`);
      return;
    }
    const fileErr = validateMeterImageFile(photoFile);
    if (fileErr) {
      toast.error(fileErr);
      return;
    }

    const fd = new FormData();
    fd.append('room_id', currentContract.room_id);
    fd.append('billing_month', currentBillingMonth);
    fd.append('current_reading', String(currentReading));
    fd.append('meter_photo', photoFile);

    setSubmitting(true);
    try {
      const res = await apiClient.post('/meter-readings', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(res.data?.message || '電表讀數與照片上傳成功！');
      setCurrentReading('');
      clearPhoto();
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '上傳電表讀數失敗'));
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
    const err = validateMeterImageFile(file);
    if (err) {
      toast.error(err);
      e.target.value = '';
      return;
    }
    if (editPhotoPreview) URL.revokeObjectURL(editPhotoPreview);
    setEditPhotoFile(file);
    setEditPhotoPreview(URL.createObjectURL(file));
  };

  const editPrevReading = useMemo(() => {
    if (!editTarget) return null;
    const targetRoomReadings = readings.filter((r) => r.room_id === editTarget.room_id);
    return getPrevReadingForMonth(targetRoomReadings, editTarget.billing_month, editTarget.reading_id);
  }, [editTarget, readings]);

  const editPrevVal = editPrevReading ? Number(editPrevReading.reading_value) : null;
  const editInputVal = editReadingValue !== '' ? Number(editReadingValue) : null;
  const isEditRollback =
    editPrevVal !== null &&
    editInputVal !== null &&
    Number.isFinite(editInputVal) &&
    editInputVal < editPrevVal;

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
      toast.success(res.data?.message || '已成功收回抄表紀錄');
      setDeleteTarget(null);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, '收回抄表紀錄失敗'));
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return <TableSkeleton rows={5} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            每月電表抄表上傳
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            填入本月電表度數並拖曳上傳清晰電表照片；房東結帳前皆可修改或收回
          </p>
        </div>
        <button
          type="button"
          onClick={fetchAll}
          className="arch-btn-secondary self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          重新整理
        </button>
      </div>

      {/* 本月抄表卡片 */}
      {!currentContract ? (
        <EmptyState
          icon={Home}
          title="目前尚無承租中的房間"
          description="待房東為您建立有效租賃合約後，即可在此上傳每月獨立電表讀數與照片。"
        />
      ) : (
        <div className="arch-card overflow-hidden">
          <div className="px-6 py-4 border-b border-line bg-surface-sub flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">
                本月抄表 — {currentContract.property_name} {currentContract.room_number} 號房
              </h2>
              <p className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                合約期間：{formatDate(currentContract.start_date)} ～{' '}
                {formatDate(currentContract.end_date)} ｜ 電價：
                {formatRate(currentContract.electricity_rate)} 元/度
              </p>
            </div>
            {prevBaselineReading && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-pine-50 border border-pine-200 text-xs">
                <span className="text-pine-700 font-semibold">
                  上期基準 ({prevBaselineReading.billing_month}
                  {prevBaselineReading.is_initial ? ' 期初' : ''})：
                </span>
                <span className="font-mono font-extrabold text-pine-900 text-sm tabular-nums">
                  {formatKwh(prevBaselineReading.reading_value)} 度
                </span>
              </div>
            )}
          </div>

          <div className="p-6 space-y-5">
            {activeContracts.length > 1 && (
              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">選擇承租房間</label>
                <select
                  value={currentContract.room_id}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="arch-input"
                >
                  {activeContracts.map((c) => (
                    <option key={c.contract_id} value={c.room_id}>
                      {c.property_name} - {c.room_number}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 情境 1：本月已抄表且已出帳（鎖定） */}
            {currentMonthReading && currentMonthReading.is_billed ? (
              <div className="rounded-2xl border border-status-paidBorder bg-status-paidBg/70 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-status-paidBg text-status-paidText border border-status-paidBorder flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-ink">
                      本月（{currentBillingMonth}）已完成抄表並出帳鎖定
                    </h3>
                    <p className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                      登錄度數：<strong className="text-ink">{formatKwh(currentMonthReading.reading_value)} 度</strong>
                      （{formatDateTime(currentMonthReading.recorded_at)}）。房東已結算當月帳單，無須重複抄表。
                    </p>
                  </div>
                </div>
                {currentMonthReading.photo_url && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox({
                        url: currentMonthReading.photo_url,
                        caption: `${currentContract.property_name} ${currentContract.room_number}｜${currentBillingMonth} 電表讀數 ${formatKwh(
                          currentMonthReading.reading_value
                        )} 度`,
                      })
                    }
                    className="arch-btn-secondary py-2 text-xs self-start sm:self-auto shrink-0"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    查看本月照片
                  </button>
                )}
              </div>
            ) : currentMonthReading && !currentMonthReading.is_billed ? (
              /* 情境 2：本月已抄表但尚未出帳 */
              <div className="rounded-2xl border border-pine-200 bg-pine-50/70 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-pine-100 text-pine-700 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-pine-900">
                      本月（{currentBillingMonth}）已完成抄表，等待房東結算帳單
                    </h3>
                    <p className="text-xs text-pine-800 mt-1 font-mono tabular-nums">
                      已登錄度數：<strong>{formatKwh(currentMonthReading.reading_value)} 度</strong>
                      （登錄者：{currentMonthReading.recorded_by_name}・
                      {formatDateTime(currentMonthReading.recorded_at)}）
                    </p>
                    <p className="text-xs text-pine-700 mt-1">
                      {canTenantManageReading(currentMonthReading)
                        ? '若發現度數或照片誤填，在房東產出帳單前皆可直接修改或收回重傳。'
                        : '此筆抄表由房東代抄登錄，如需異動請聯繫房東處理。'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {currentMonthReading.photo_url && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          url: currentMonthReading.photo_url,
                          caption: `${currentContract.property_name} ${currentContract.room_number}｜${currentBillingMonth} 電表讀數 ${formatKwh(
                            currentMonthReading.reading_value
                          )} 度`,
                        })
                      }
                      className="arch-btn-secondary py-2 text-xs"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      查看照片
                    </button>
                  )}
                  {canTenantManageReading(currentMonthReading) && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(currentMonthReading)}
                        className="arch-btn-primary py-2 text-xs"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        修改本月抄表
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(currentMonthReading)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-status-dangerBorder text-status-dangerText text-xs font-semibold hover:bg-status-dangerBg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        收回重填
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : !isCurrentMonthWithinContract ? (
              <div className="rounded-2xl border border-status-warnBorder bg-status-warnBg p-4 flex items-start gap-3 text-sm text-ink">
                <AlertCircle className="w-5 h-5 text-status-warnText shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">目前月份（{currentBillingMonth}）不在有效合約期間內</p>
                  <p className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                    您的合約有效月份為 {contractStartYm} ～ {contractEndYm}，如有異常請聯繫房東確認租約日期。
                  </p>
                </div>
              </div>
            ) : (
              /* 情境 4：本月尚未抄表 -> 上傳表單（支援拖曳與防呆提醒） */
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-sm font-semibold text-ink mb-1.5">
                      本次計費月份
                    </label>
                    <div className="w-full rounded-xl border border-line bg-surface-sub px-3.5 py-2.5 text-sm font-mono font-bold text-ink tabular-nums flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-pine-700" />
                      {currentBillingMonth}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="tenant-current-reading"
                      className="block text-sm font-semibold text-ink mb-1.5"
                    >
                      本期電表度數 (度) <span className="text-status-dangerText">*</span>
                    </label>
                    <input
                      id="tenant-current-reading"
                      type="number"
                      min="0"
                      step="0.1"
                      required
                      value={currentReading}
                      onChange={(e) => setCurrentReading(e.target.value)}
                      placeholder={prevVal !== null ? `須 ≥ ${formatKwh(prevVal)}` : '例：1350.5'}
                      className={`arch-input font-mono tabular-nums ${
                        isRollback ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                      }`}
                    />
                  </div>
                </div>

                {isRollback && (
                  <div className="p-3.5 rounded-xl bg-status-dangerBg border border-status-dangerBorder flex items-center gap-2.5 text-sm text-status-dangerText font-semibold">
                    <AlertCircle className="w-5 h-5 shrink-0" />
                    <span>
                      本期電表度數不可小於上期度數（{formatKwh(prevVal)} 度），請重新核對電表數字。
                    </span>
                  </div>
                )}

                {estimatedUsage && (
                  <div className="p-4 rounded-xl bg-status-paidBg border border-status-paidBorder flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 text-status-paidText font-bold">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span className="font-mono tabular-nums">
                        即時試算本期用電：{formatKwh(estimatedUsage.kwh)} 度
                      </span>
                    </div>
                    <span className="text-xs sm:text-sm font-mono font-extrabold text-pine-900 tabular-nums">
                      預估獨立電費：{formatCurrency(estimatedUsage.estCost)}（不含公電分攤）
                    </span>
                  </div>
                )}

                {spikeWarning && !isRollback && (
                  <div className="p-3.5 rounded-xl bg-status-warnBg border border-status-warnBorder flex items-start gap-2.5 text-xs text-status-warnText">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      友善防呆提醒：本次試算用電較您歷史月均（{formatKwh(spikeWarning.averageKwh)} 度）高出約{' '}
                      <strong>{spikeWarning.ratioPercent}%</strong>，請再核對一次電表數字與小數點位置。
                    </span>
                  </div>
                )}

                {/* 圖片拖曳上傳區 */}
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    獨立電表照片 (僅限 JPG / PNG，檔案大小 ≤ 5 MB){' '}
                    <span className="text-status-dangerText">*</span>
                  </label>

                  {photoPreview ? (
                    <div className="relative rounded-2xl border border-line bg-surface-sub p-4 text-center">
                      <button
                        type="button"
                        onClick={clearPhoto}
                        className="absolute top-3 right-3 p-1.5 rounded-full bg-surface border border-line text-ink-muted hover:text-status-dangerText shadow-sm"
                        aria-label="移除已選照片"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <img
                        src={photoPreview}
                        alt="電表照片上傳預覽"
                        className="max-h-56 mx-auto rounded-xl object-contain border border-line bg-surface"
                      />
                      <p className="mt-2 text-xs text-ink-muted">
                        已選擇檔案：
                        <span className="font-semibold text-ink">{photoFile?.name}</span>（
                        {(photoFile.size / 1024).toFixed(1)} KB）
                      </p>
                    </div>
                  ) : (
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
                      className={`flex flex-col items-center justify-center w-full border-2 border-dashed rounded-2xl p-8 cursor-pointer transition-colors ${
                        dragActive
                          ? 'border-pine-700 bg-pine-50/70'
                          : 'border-line-strong hover:border-pine-500 hover:bg-surface-sub'
                      }`}
                    >
                      <Upload className="w-8 h-8 text-pine-700 mb-2.5" />
                      <p className="text-sm font-bold text-ink">
                        點擊選擇、拍照或直接拖曳電表照片至此
                      </p>
                      <p className="text-xs text-ink-subtle mt-1">
                        僅支援 JPG、PNG 格式，單檔上限 5 MB
                      </p>
                      <input
                        type="file"
                        accept="image/jpeg,image/png"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting || isRollback}
                    className="arch-btn-primary px-6 py-2.5"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Zap className="w-4 h-4" />
                    )}
                    {submitting ? '上傳中...' : `送出 ${currentBillingMonth} 電表讀數`}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 歷史抄表紀錄 */}
      <div className="arch-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">歷史抄表紀錄</h2>
          <span className="text-xs text-ink-muted font-mono tabular-nums">
            共 {readings.length} 筆
          </span>
        </div>

        {readings.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">目前尚無抄表歷史紀錄</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-sub text-ink-muted text-xs uppercase border-b border-line">
                <tr>
                  <th className="px-5 py-3 font-semibold">計費月份</th>
                  <th className="px-5 py-3 font-semibold">類型</th>
                  <th className="px-5 py-3 font-semibold text-right">電表度數</th>
                  <th className="px-5 py-3 font-semibold">登錄者與時間</th>
                  <th className="px-5 py-3 font-semibold text-right">電表照片</th>
                  <th className="px-5 py-3 font-semibold text-right">狀態 / 操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {readings.map((r) => {
                  const canManage = canTenantManageReading(r);
                  return (
                    <tr key={r.reading_id} className="hover:bg-surface-sub/60 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-bold text-ink tabular-nums whitespace-nowrap">
                        {r.billing_month}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {r.is_initial ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-surface-sub text-ink-muted border border-line-strong">
                            起租期初基準
                          </span>
                        ) : (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-pine-50 text-pine-700 border border-pine-200">
                            月度抄表
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-bold text-ink tabular-nums whitespace-nowrap">
                        {formatKwh(r.reading_value)} 度
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-xs font-semibold text-ink">{r.recorded_by_name}</p>
                        <p className="text-xs text-ink-subtle font-mono tabular-nums">
                          {formatDateTime(r.recorded_at)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {r.photo_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                url: r.photo_url,
                                caption: `${r.property_name} ${r.room_number}｜${r.billing_month} 電表讀數 ${formatKwh(
                                  r.reading_value
                                )} 度`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pine-50 text-pine-700 border border-pine-200 text-xs font-semibold hover:bg-pine-100"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            查看照片
                          </button>
                        ) : (
                          <span className="text-xs text-ink-subtle">無照片</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {r.is_initial ? (
                          <span className="text-xs text-ink-subtle">期初基準</span>
                        ) : r.is_billed ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-surface-sub text-ink-muted border border-line-strong">
                            <Lock className="w-3 h-3" />
                            已出帳鎖定
                          </span>
                        ) : canManage ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-pine-200 bg-pine-50 text-pine-700 text-xs font-semibold hover:bg-pine-100"
                            >
                              <Pencil className="w-3 h-3" />
                              修改
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-status-dangerBorder bg-status-dangerBg text-status-dangerText text-xs font-semibold hover:opacity-85"
                            >
                              <Trash2 className="w-3 h-3" />
                              收回
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-status-warnBg text-status-warnText border border-status-warnBorder">
                            待房東結算
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 修改尚未出帳抄表 Modal */}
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
                修改 {editTarget.billing_month} 電表抄表紀錄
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
              {editPrevReading && (
                <div className="p-3 rounded-xl bg-surface-sub border border-line flex items-center justify-between text-xs">
                  <span className="text-ink-muted">
                    上期基準度數（{editPrevReading.billing_month}
                    {editPrevReading.is_initial ? ' 期初' : ''}）
                  </span>
                  <span className="font-mono font-bold text-ink text-sm tabular-nums">
                    {formatKwh(editPrevReading.reading_value)} 度
                  </span>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  本期電表度數 (度) <span className="text-status-dangerText">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  required
                  value={editReadingValue}
                  onChange={(e) => setEditReadingValue(e.target.value)}
                  className={`arch-input font-mono tabular-nums ${
                    isEditRollback ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                  }`}
                />
                {isEditRollback && (
                  <p className="mt-1.5 text-xs text-status-dangerText flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    電表度數不可小於上期度數 ({formatKwh(editPrevVal)} 度)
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
                  disabled={updating || isEditRollback}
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
        title="收回本月抄表紀錄"
        description={
          deleteTarget
            ? `確定要收回刪除 ${deleteTarget.billing_month} 的抄表紀錄（${formatKwh(
                deleteTarget.reading_value
              )} 度）與照片嗎？收回後您可以立即重新上傳正確度數。`
            : ''
        }
        confirmText="確認收回刪除"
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
