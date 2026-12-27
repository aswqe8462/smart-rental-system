import React, { useCallback, useEffect, useState } from 'react';
import { Gauge, Plus, X, Loader2, RefreshCw, Pencil } from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import { formatPercent } from '../../utils/format';

export default function LandlordSharedMetersPage() {
  const toast = useToast();
  const [meters, setMeters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMeter, setEditingMeter] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ meter_name: '', description: '' });
  const [formError, setFormError] = useState('');

  const fetchMeters = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/shared-meters');
      setMeters(res.data?.data?.shared_meters || []);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入公用電表清單'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchMeters();
  }, [fetchMeters]);

  const openCreateModal = () => {
    setEditingMeter(null);
    setForm({ meter_name: '', description: '' });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (meter) => {
    setEditingMeter(meter);
    setForm({
      meter_name: meter.meter_name || '',
      description: meter.description || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.meter_name.trim()) {
      setFormError('請輸入公用電表名稱');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        meter_name: form.meter_name.trim(),
        description: form.description.trim() || null,
      };
      const res = editingMeter
        ? await apiClient.put(`/shared-meters/${editingMeter.shared_meter_id}`, payload)
        : await apiClient.post('/shared-meters', {
            meter_name: payload.meter_name,
            description: payload.description || undefined,
          });
      toast.success(
        res.data?.message || (editingMeter ? '公用電表資訊已更新' : '公用電表建立成功')
      );
      setModalOpen(false);
      setEditingMeter(null);
      setForm({ meter_name: '', description: '' });
      setFormError('');
      await fetchMeters();
    } catch (err) {
      toast.error(getErrorMessage(err, editingMeter ? '更新公用電表失敗' : '建立公用電表失敗'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">公用電表管理</h1>
          <p className="text-sm text-slate-500 mt-1">
            管理公共區域電表（如走廊照明、洗衣機、梯間公電），即時檢視各公電表已分配比例總和
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchMeters}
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
            新增公用電表
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="載入公用電表清單中..." />
      ) : meters.length === 0 ? (
        <EmptyState
          icon={Gauge}
          title="尚未建立任何公用電表"
          description="若您的出租物件需要分攤公共區域電費，請先建立公用電表，後續建立房間時即可設定分攤比例。"
          actionLabel="新增第一個公用電表"
          onAction={openCreateModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {meters.map((m) => {
            const ratio = Number(m.total_split_ratio || 0);
            const pct = Math.min(100, Math.round(ratio * 10000) / 100);
            const remainingPct = Math.max(0, Math.round((1 - ratio) * 10000) / 100);
            const isFull = ratio >= 1;

            return (
              <div
                key={m.shared_meter_id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <Gauge className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-slate-900 truncate">{m.meter_name}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          已綁定{' '}
                          <span className="font-semibold text-slate-700 tabular-nums">
                            {m.bound_rooms_count}
                          </span>{' '}
                          間房
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                        isFull
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-sky-50 text-sky-700 border-sky-200'
                      }`}
                    >
                      {isFull ? '已分配 100%' : `剩餘 ${remainingPct.toFixed(2)}%`}
                    </span>
                  </div>

                  {m.description && (
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">{m.description}</p>
                  )}
                </div>

                {/* 分攤進度條與編輯操作 */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-500 font-medium">已分配分攤比例總和</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatPercent(ratio)} / 100.00%
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isFull ? 'bg-emerald-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      編輯名稱與說明
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 新增／編輯公用電表 Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingMeter ? '編輯公用電表' : '新增公用電表'}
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
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  公用電表名稱 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={form.meter_name}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, meter_name: e.target.value }));
                    if (formError) setFormError('');
                  }}
                  placeholder="例：三樓走廊與洗衣機公電"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {formError && <p className="mt-1 text-xs text-rose-600">{formError}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  用途說明（選填）
                </label>
                <textarea
                  rows={3}
                  maxLength={255}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="例：包含 3F 梯間照明、飲水機及共用洗衣機"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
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
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingMeter ? '儲存變更' : '建立公電表'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
