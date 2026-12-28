import React, { useCallback, useEffect, useState } from 'react';
import { Gauge, Plus, X, Loader2, RefreshCw, Pencil } from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { CardGridSkeleton } from '../../components/common/SkeletonLoader';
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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            公用電表管理
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            管理公共區域電表（走廊照明、洗衣機、梯間公電），即時檢視已分配分攤比例總和
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={fetchMeters} className="arch-btn-secondary">
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <button type="button" onClick={openCreateModal} className="arch-btn-primary">
            <Plus className="w-4 h-4" />
            新增公用電表
          </button>
        </div>
      </div>

      {loading ? (
        <CardGridSkeleton count={3} />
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
                className="arch-card-hover p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-pine-50 text-pine-700 flex items-center justify-center shrink-0">
                        <Gauge className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-ink truncate">{m.meter_name}</h3>
                        <p className="text-xs text-ink-muted mt-0.5">
                          已綁定{' '}
                          <span className="font-mono font-bold text-ink tabular-nums">
                            {m.bound_rooms_count}
                          </span>{' '}
                          間房
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                        isFull
                          ? 'bg-status-paidBg text-status-paidText border-status-paidBorder'
                          : 'bg-terracotta-50 text-terracotta-700 border-terracotta-200'
                      }`}
                    >
                      {isFull ? '已分配 100%' : `剩餘 ${remainingPct.toFixed(2)}%`}
                    </span>
                  </div>

                  {m.description && (
                    <p className="mt-3 text-sm text-ink-muted leading-relaxed">{m.description}</p>
                  )}
                </div>

                <div className="pt-3.5 border-t border-line space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-ink-muted font-medium">已分配比例總和</span>
                      <span className="font-mono font-bold text-ink tabular-nums">
                        {formatPercent(ratio)} / 100.00%
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-surface-sub overflow-hidden border border-line/60">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isFull ? 'bg-pine-700' : 'bg-terracotta-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-pine-200 bg-pine-50 text-pine-700 text-xs font-semibold hover:bg-pine-100 transition-colors"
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
          className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-ink/45 backdrop-blur-[2px]"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-2xl border border-line shadow-panel overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-line bg-surface-sub flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">
                {editingMeter ? '編輯公用電表' : '新增公用電表'}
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
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  公用電表名稱 <span className="text-status-dangerText">*</span>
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
                  className="arch-input"
                />
                {formError && <p className="mt-1 text-xs text-status-dangerText">{formError}</p>}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">
                  用途說明（選填）
                </label>
                <textarea
                  rows={3}
                  maxLength={255}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="例：包含 3F 梯間照明、飲水機及共用洗衣機"
                  className="arch-input"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="arch-btn-secondary py-2"
                >
                  取消
                </button>
                <button type="submit" disabled={submitting} className="arch-btn-primary py-2">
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
