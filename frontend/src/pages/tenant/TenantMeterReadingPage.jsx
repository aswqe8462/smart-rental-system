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
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import ImageLightbox from '../../components/common/ImageLightbox';
import {
  formatCurrency,
  formatDateTime,
  formatKwh,
  formatRate,
  getCurrentBillingMonth,
} from '../../utils/format';
import { BILLING_MONTH_REGEX, validateMeterImageFile } from '../../utils/validators';

export default function TenantMeterReadingPage() {
  const toast = useToast();
  const [contracts, setContracts] = useState([]);
  const [readings, setReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [billingMonth, setBillingMonth] = useState(getCurrentBillingMonth());
  const [currentReading, setCurrentReading] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');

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

  const activeContracts = useMemo(
    () => contracts.filter((c) => c.status === 'ACTIVE'),
    [contracts]
  );

  const currentContract = useMemo(
    () =>
      activeContracts.find((c) => c.room_id === selectedRoomId) || activeContracts[0] || null,
    [activeContracts, selectedRoomId]
  );

  // 取得目前房間最新一筆讀數作為上期基準
  const latestReading = useMemo(() => {
    if (!currentContract) return null;
    const roomReadings = readings.filter((r) => r.room_id === currentContract.room_id);
    if (roomReadings.length === 0) return null;
    return [...roomReadings].sort(
      (a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime()
    )[0];
  }, [currentContract, readings]);

  const prevVal = latestReading ? Number(latestReading.reading_value) : null;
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
    if (!BILLING_MONTH_REGEX.test(billingMonth)) {
      toast.error('計費月份格式須為 YYYY-MM');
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
    fd.append('billing_month', billingMonth);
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

  if (loading) {
    return <LoadingSpinner text="載入電表抄表紀錄中..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">每月電表抄表上傳</h1>
          <p className="text-sm text-slate-500 mt-1">
            登錄當期獨立電表讀數並附上清晰電表照片，系統自動比對上期度數避免筆誤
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

      {/* 上傳抄表表單 */}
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
                上傳本期讀數 — {currentContract.property_name} {currentContract.room_number} 號房
              </h2>
              <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                合約電價：{formatRate(currentContract.electricity_rate)} 元/度
              </p>
            </div>
            {latestReading && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs">
                <span className="text-indigo-700 font-medium">
                  上期度數 ({latestReading.billing_month}
                  {latestReading.is_initial ? ' 期初' : ''})：
                </span>
                <span className="font-extrabold text-indigo-900 text-sm tabular-nums">
                  {formatKwh(latestReading.reading_value)} 度
                </span>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor="tenant-billing-month" className="block text-sm font-medium text-slate-700 mb-1.5">
                  計費月份 (YYYY-MM) <span className="text-rose-500">*</span>
                </label>
                <input
                  id="tenant-billing-month"
                  type="month"
                  required
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label htmlFor="tenant-current-reading" className="block text-sm font-medium text-slate-700 mb-1.5">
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
                獨立電表照片 (僅限 JPG / PNG，檔案大小 ≤ 5 MB) <span className="text-rose-500">*</span>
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
                    已選擇檔案：<span className="font-medium text-slate-700">{photoFile?.name}</span>（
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
                {submitting ? '上傳中...' : '送出本月電表讀數'}
              </button>
            </div>
          </form>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {readings.map((r) => (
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ImageLightbox
        imageUrl={lightbox?.url}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
