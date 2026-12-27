import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Zap,
  Upload,
  AlertCircle,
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
import LoadingSpinner from '../../components/common/LoadingSpinner';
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
  const [lightbox, setLightbox] = useState(null);

  // 房客端固定鎖定為台灣時區系統當月 (方案 A)
  const currentBillingMonth = getCurrentBillingMonth();

  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [currentReading, setCurrentReading] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');

  // 修改尚未出帳抄表 Modal 狀態
  const [editTarget, setEditTarget] = useState(null);
  const [editReadingValue, setEditReadingValue] = useState('');
  const [editPhotoFile, setEditPhotoFile] = useState(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState('');
  const [updating, setUpdating] = useState(false);

  // 收回刪除確認 Modal 狀態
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

  // 本月是否已有正式抄表紀錄
  const currentMonthReading = useMemo(
    () =>
      currentRoomReadings.find((r) => r.billing_month === currentBillingMonth && !r.is_initial) ||
      null,
    [currentRoomReadings, currentBillingMonth]
  );

  // 取得早於本月（或本月期初）的最新基準讀數作為上期度數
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

  // 判斷某筆紀錄是否可由目前房客修改或收回（當月 + 非期初 + 未出帳 + 本人登錄 + 目前承租房間）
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

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateMeterImageFile(file);
    if (err) {
      toast.error(err);
      e.target.value = '';
      return;
    }
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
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
      toast.error(`本月 (${currentBillingMonth}) 不在有效合約期間 (${contractStartYm} ~ ${contractEndYm}) 內`);
      return;
    }
    if (currentReading === '' || !Number.isFinite(Number(currentReading)) || Number(currentReading) < 0) {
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

  // 開啟修改 Modal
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
    return <LoadingSpinner text="載入電表抄表紀錄中..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">每月電表抄表上傳</h1>
          <p className="text-sm text-slate-500 mt-1">
            填入本月電表度數並上傳清晰電表照片；房東結帳前皆可自行修改或收回
          </p>
        </div>
        <button
          type="button"
          onClick={fetchAll}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 self-start sm:self-auto"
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
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                本月抄表 — {currentContract.property_name} {currentContract.room_number} 號房
              </h2>
              <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                合約期間：{formatDate(currentContract.start_date)} ～{' '}
                {formatDate(currentContract.end_date)} ｜ 合約電價：
                {formatRate(currentContract.electricity_rate)} 元/度
              </p>
            </div>
            {prevBaselineReading && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs">
                <span className="text-indigo-700 font-medium">
                  上期基準 ({prevBaselineReading.billing_month}
                  {prevBaselineReading.is_initial ? ' 期初' : ''})：
                </span>
                <span className="font-extrabold text-indigo-900 text-sm tabular-nums">
                  {formatKwh(prevBaselineReading.reading_value)} 度
                </span>
              </div>
            )}
          </div>

          <div className="p-6 space-y-5">
            {activeContracts.length > 1 && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  選擇承租房間
                </label>
                <select
                  value={currentContract.room_id}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm"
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
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-emerald-950">
                      本月（{currentBillingMonth}）已完成抄表並出帳鎖定
                    </h3>
                    <p className="text-xs text-emerald-800 mt-1 tabular-nums">
                      登錄度數：<strong>{formatKwh(currentMonthReading.reading_value)} 度</strong>
                      （登錄時間：{formatDateTime(currentMonthReading.recorded_at)}）。房東已結算當月帳單，無須重複抄表。
                    </p>
                  </div>
                </div>
                {currentMonthReading.photo_url && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox({
                        url: currentMonthReading.photo_url,
                        caption: `${currentContract.property_name} ${currentContract.room_number}｜${currentBillingMonth} 電表讀數 ${formatKwh(currentMonthReading.reading_value)} 度`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-50 self-start sm:self-auto shrink-0"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    查看本月照片
                  </button>
                )}
              </div>
            ) : currentMonthReading && !currentMonthReading.is_billed ? (
              /* 情境 2：本月已抄表但尚未出帳（可修改或收回） */
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-indigo-950">
                      本月（{currentBillingMonth}）已完成抄表，等待房東結算帳單
                    </h3>
                    <p className="text-xs text-indigo-800 mt-1 tabular-nums">
                      已登錄度數：<strong>{formatKwh(currentMonthReading.reading_value)} 度</strong>
                      （登錄者：{currentMonthReading.recorded_by_name}・
                      {formatDateTime(currentMonthReading.recorded_at)}）
                    </p>
                    {canTenantManageReading(currentMonthReading) ? (
                      <p className="text-xs text-indigo-700 mt-1">
                        若發現度數或照片誤填，在房東產出帳單前皆可直接修改或收回重傳。
                      </p>
                    ) : (
                      <p className="text-xs text-indigo-700 mt-1">
                        此筆抄表由房東代抄登錄，如需異動請聯繫房東處理。
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {currentMonthReading.photo_url && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          url: currentMonthReading.photo_url,
                          caption: `${currentContract.property_name} ${currentContract.room_number}｜${currentBillingMonth} 電表讀數 ${formatKwh(currentMonthReading.reading_value)} 度`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-indigo-200 text-indigo-700 text-xs font-semibold hover:bg-indigo-50"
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
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        修改本月抄表
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(currentMonthReading)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        收回重填
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : !isCurrentMonthWithinContract ? (
              /* 情境 3：系統當月不在合約有效期間內 */
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-sm text-amber-900">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">目前月份（{currentBillingMonth}）不在有效合約期間內</p>
                  <p className="text-xs text-amber-800 mt-1 tabular-nums">
                    您的合約有效月份為 {contractStartYm} ～ {contractEndYm}，如有異常請聯繫房東確認租約日期。
                  </p>
                </div>
              </div>
            ) : (
              /* 情境 4：本月尚未抄表 -> 顯示快速上傳表單（鎖定當月） */
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      本次計費月份
                    </label>
                    <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 tabular-nums flex items-center">
                      <span className="inline-flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-indigo-600" />
                        {currentBillingMonth}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="tenant-current-reading"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      本期電表度數 (度) <span className="text-rose-500">*</span>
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
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        isRollback ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                      }`}
                    />
                  </div>
                </div>

                {/* 即時試算或倒退警示 */}
                {isRollback && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-sm text-rose-700 font-medium">
                    <AlertCircle className="w-5 h-5 shrink-0" />
                    <span>
                      本期電表度數不可小於上期度數（{formatKwh(prevVal)} 度），請重新核對電表數字。
                    </span>
                  </div>
                )}

                {estimatedUsage && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 text-emerald-800 font-semibold">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span className="tabular-nums">
                        即時試算本期用電：{formatKwh(estimatedUsage.kwh)} 度
                      </span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-emerald-900 tabular-nums">
                      預估獨立電費：{formatCurrency(estimatedUsage.estCost)}（不含公電分攤）
                    </span>
                  </div>
                )}

                {/* 圖片上傳與即時預覽 */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    獨立電表照片 (僅限 JPG / PNG，檔案大小 ≤ 5 MB){' '}
                    <span className="text-rose-500">*</span>
                  </label>

                  {photoPreview ? (
                    <div className="relative rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                      <button
                        type="button"
                        onClick={clearPhoto}
                        className="absolute top-3 right-3 p-1.5 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-rose-600 shadow-sm"
                        aria-label="移除已選照片"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <img
                        src={photoPreview}
                        alt="電表照片上傳預覽"
                        className="max-h-56 mx-auto rounded-lg object-contain border border-slate-200 bg-white"
                      />
                      <p className="mt-2 text-xs text-slate-500">
                        已選擇檔案：
                        <span className="font-medium text-slate-700">{photoFile?.name}</span>（
                        {(photoFile.size / 1024).toFixed(1)} KB）
                      </p>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center w-full border-2 border-dashed border-slate-300 rounded-xl p-8 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors">
                      <Upload className="w-8 h-8 text-slate-400 mb-2.5" />
                      <p className="text-sm font-semibold text-slate-700">
                        點擊選擇或拍照上傳電表照片
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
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
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-50"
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
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">歷史抄表紀錄</h2>
          <span className="text-xs text-slate-500 tabular-nums">共 {readings.length} 筆</span>
        </div>

        {readings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">目前尚無抄表歷史紀錄</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">計費月份</th>
                  <th className="px-5 py-3 font-semibold">類型</th>
                  <th className="px-5 py-3 font-semibold text-right">電表度數</th>
                  <th className="px-5 py-3 font-semibold">登錄者與時間</th>
                  <th className="px-5 py-3 font-semibold text-right">電表照片</th>
                  <th className="px-5 py-3 font-semibold text-right">狀態 / 操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {readings.map((r) => {
                  const canManage = canTenantManageReading(r);
                  return (
                    <tr key={r.reading_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {r.billing_month}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {r.is_initial ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            起租期初基準
                          </span>
                        ) : (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            月度抄表
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatKwh(r.reading_value)} 度
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-xs font-medium text-slate-800">{r.recorded_by_name}</p>
                        <p className="text-xs text-slate-400 tabular-nums">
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
                                caption: `${r.property_name} ${r.room_number}｜${r.billing_month} 電表讀數 ${formatKwh(r.reading_value)} 度`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            查看照片
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">無照片</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {r.is_initial ? (
                          <span className="text-xs text-slate-400">期初基準</span>
                        ) : r.is_billed ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            <Lock className="w-3 h-3" />
                            已出帳鎖定
                          </span>
                        ) : canManage ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                            >
                              <Pencil className="w-3 h-3" />
                              修改
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                            >
                              <Trash2 className="w-3 h-3" />
                              收回
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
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
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={closeEditModal}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                修改 {editTarget.billing_month} 電表抄表紀錄
              </h3>
              <button
                type="button"
                disabled={updating}
                onClick={closeEditModal}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateSubmit} className="p-6 overflow-y-auto space-y-4">
              {editPrevReading && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    上期基準度數（{editPrevReading.billing_month}
                    {editPrevReading.is_initial ? ' 期初' : ''}）
                  </span>
                  <span className="font-bold text-slate-900 text-sm tabular-nums">
                    {formatKwh(editPrevReading.reading_value)} 度
                  </span>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  本期電表度數 (度) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  required
                  value={editReadingValue}
                  onChange={(e) => setEditReadingValue(e.target.value)}
                  className={`w-full rounded-lg border px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isEditRollback ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                {isEditRollback && (
                  <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    電表度數不可小於上期度數 ({formatKwh(editPrevVal)} 度)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  更換電表照片（選填，不重傳則保留原照片）
                </label>
                <label className="flex flex-col items-center justify-center w-full border-2 border-dashed border-slate-300 rounded-xl p-5 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors">
                  {editPhotoPreview ? (
                    <div className="space-y-2 text-center">
                      <img
                        src={editPhotoPreview}
                        alt="新電表照片預覽"
                        className="max-h-40 rounded-lg mx-auto object-contain border border-slate-200"
                      />
                      <p className="text-xs text-indigo-700 font-medium">
                        將替換為新照片：{editPhotoFile?.name}
                      </p>
                    </div>
                  ) : editTarget.photo_url ? (
                    <div className="space-y-2 text-center">
                      <img
                        src={editTarget.photo_url}
                        alt="原電表照片"
                        className="max-h-36 rounded-lg mx-auto object-contain border border-slate-200"
                      />
                      <p className="text-xs text-slate-500">目前保留原照片（點擊可選擇新照片取代）</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-700">點擊上傳電表照片</p>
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

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={updating}
                  onClick={closeEditModal}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={updating || isEditRollback}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {updating && <Loader2 className="w-4 h-4 animate-spin" />}
                  儲存修改
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 收回刪除確認 Modal */}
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
