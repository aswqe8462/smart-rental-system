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
  Pencil,
  Trash2,
  Lock,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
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

  // 取得該房全部讀數供房東代抄依選定月份即時比對上下期區間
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

  // 編輯時取得該房全部讀數做上下期驗證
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
    setModalOpen(true);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const errMsg = validateMeterImageFile(file);
    if (errMsg) {
      toast.error(errMsg);
      e.target.value = '';
      return;
    }
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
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

  // 開啟修改未出帳抄表 Modal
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">抄表紀錄與代抄上傳</h1>
          <p className="text-sm text-slate-500 mt-1">
            檢視所有房間歷史抄表度數與電表照片佐證，支援房東代抄及尚未出帳紀錄之修改與刪除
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
            onClick={openProxyModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            房東代抄上傳
          </button>
        </div>
      </div>

      {/* 篩選列 */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={filters.room_id}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, room_id: e.target.value }));
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <button
            type="button"
            onClick={() => {
              if (filters.room_id || filters.billing_month) {
                setLoading(true);
                setFilters({ room_id: '', billing_month: '' });
              }
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-600 text-sm font-medium hover:bg-slate-50"
          >
            清除篩選
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="載入抄表紀錄中..." />
      ) : readings.length === 0 ? (
        <EmptyState
          icon={Camera}
          title="查無抄表紀錄"
          description="建立租約時會自動寫入期初電表基準度數，您也可以點擊上方按鈕進行房東代抄上傳。"
          actionLabel="立即代抄上傳"
          onAction={openProxyModal}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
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
              <tbody className="divide-y divide-slate-100">
                {readings.map((item) => (
                  <tr key={item.reading_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">
                        {item.property_name} {item.room_number}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {item.billing_month}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {item.is_initial ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          起租期初基準
                        </span>
                      ) : (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          月度正式抄表
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatKwh(item.reading_value)} 度
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-slate-800 text-xs font-medium">{item.recorded_by_name}</p>
                      <p className="text-slate-400 text-xs tabular-nums">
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
                              caption: `${item.property_name} ${item.room_number}｜${item.billing_month} 電表讀數 ${formatKwh(item.reading_value)} 度`,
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
                      {item.is_initial ? (
                        <span className="text-xs text-slate-400">期初基準</span>
                      ) : item.is_billed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          <Lock className="w-3 h-3" />
                          已出帳鎖定
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                          >
                            <Pencil className="w-3 h-3" />
                            修改
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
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
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">房東代抄上傳電表讀數</h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    選擇房間 <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={form.room_id}
                    onChange={(e) => setForm((p) => ({ ...p, room_id: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {rooms.map((r) => (
                      <option key={r.room_id} value={r.room_id}>
                        {r.property_name} - {r.room_number}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    計費月份 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="month"
                    required
                    min={contractStartYm || undefined}
                    max={contractEndYm || undefined}
                    value={form.billing_month}
                    onChange={(e) => setForm((p) => ({ ...p, billing_month: e.target.value }))}
                    className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      isMonthOutOfContract ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                    }`}
                  />
                </div>
              </div>

              {selectedRoomActiveContract && (
                <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 text-xs text-indigo-800 tabular-nums">
                  目前有效合約期間：<strong>{contractStartYm} ～ {contractEndYm}</strong>（承租人：
                  {selectedRoomActiveContract.tenant_name}）
                  {isMonthOutOfContract && (
                    <p className="mt-1 text-rose-600 font-semibold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      選定月份超出有效合約期間，請重新選擇。
                    </p>
                  )}
                </div>
              )}

              {proxyBounds.prevReading && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    上期基準度數（{proxyBounds.prevReading.billing_month}
                    {proxyBounds.prevReading.is_initial ? ' 期初' : ''}）
                  </span>
                  <span className="font-bold text-slate-900 text-sm tabular-nums">
                    {formatKwh(proxyBounds.prevReading.reading_value)} 度
                  </span>
                </div>
              )}

              {proxyBounds.nextReading && (
                <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 flex items-center justify-between text-xs">
                  <span className="text-amber-800">
                    後續月份已抄表度數（{proxyBounds.nextReading.billing_month}）
                  </span>
                  <span className="font-bold text-amber-900 text-sm tabular-nums">
                    須 ≤ {formatKwh(proxyBounds.nextReading.reading_value)} 度
                  </span>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  本期電表讀數 (度) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  required
                  value={form.current_reading}
                  onChange={(e) => setForm((p) => ({ ...p, current_reading: e.target.value }))}
                  placeholder="例：1350.5"
                  className={`w-full rounded-lg border px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isRollback || isOverNext ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                {isRollback && (
                  <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    本期電表度數不可小於上期度數 ({formatKwh(prevVal)} 度)
                  </p>
                )}
                {isOverNext && (
                  <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    本期電表度數不可大於後續月份度數 ({formatKwh(nextVal)} 度)
                  </p>
                )}
                {estimatedKwh !== null && !isOverNext && (
                  <p className="mt-1.5 text-xs text-emerald-700 font-medium tabular-nums">
                    試算本期獨立用電度數：{formatKwh(estimatedKwh)} 度
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  電表照片 (JPG / PNG，≤ 5 MB) <span className="text-rose-500">*</span>
                </label>
                <label className="flex flex-col items-center justify-center w-full border-2 border-dashed border-slate-300 rounded-xl p-5 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors">
                  {photoPreview ? (
                    <div className="space-y-2 text-center">
                      <img
                        src={photoPreview}
                        alt="預覽電表照片"
                        className="max-h-40 rounded-lg mx-auto object-contain border border-slate-200"
                      />
                      <p className="text-xs text-slate-500">{photoFile?.name}（點擊可重新選擇）</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-700">點擊上傳電表照片</p>
                      <p className="text-xs text-slate-400 mt-0.5">支援 JPG、PNG，上限 5 MB</p>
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
                  disabled={
                    submitting ||
                    isRollback ||
                    isOverNext ||
                    isMonthOutOfContract ||
                    rooms.length === 0
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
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
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={closeEditModal}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                修改抄表紀錄 — {editTarget.property_name} {editTarget.room_number}（
                {editTarget.billing_month}）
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
              {editBounds.prevReading && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    上期基準度數（{editBounds.prevReading.billing_month}
                    {editBounds.prevReading.is_initial ? ' 期初' : ''}）
                  </span>
                  <span className="font-bold text-slate-900 text-sm tabular-nums">
                    {formatKwh(editBounds.prevReading.reading_value)} 度
                  </span>
                </div>
              )}

              {editBounds.nextReading && (
                <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 flex items-center justify-between text-xs">
                  <span className="text-amber-800">
                    後續月份已抄表度數（{editBounds.nextReading.billing_month}）
                  </span>
                  <span className="font-bold text-amber-900 text-sm tabular-nums">
                    須 ≤ {formatKwh(editBounds.nextReading.reading_value)} 度
                  </span>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  電表度數 (度) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  required
                  value={editReadingValue}
                  onChange={(e) => setEditReadingValue(e.target.value)}
                  className={`w-full rounded-lg border px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isEditRollback || isEditOverNext
                      ? 'border-rose-400 bg-rose-50/40'
                      : 'border-slate-300'
                  }`}
                />
                {isEditRollback && (
                  <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    電表度數不可小於上期度數 ({formatKwh(editPrevVal)} 度)
                  </p>
                )}
                {isEditOverNext && (
                  <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    電表度數不可大於後續月份度數 ({formatKwh(editNextVal)} 度)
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
                  disabled={updating || isEditRollback || isEditOverNext}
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

      {/* 刪除確認 Modal */}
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
