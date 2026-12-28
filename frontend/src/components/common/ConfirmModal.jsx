import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, X, Loader2 } from 'lucide-react';

/**
 * 通用二次確認視窗（支援高風險動作確認與選填／必填文字原因）
 */
export default function ConfirmModal({
  isOpen,
  title,
  description,
  confirmText = '確認執行',
  cancelText = '取消',
  variant = 'danger', // 'danger' | 'primary' | 'success'
  requireInput = false,
  inputLabel = '請輸入原因說明',
  inputPlaceholder = '',
  inputMaxLength = 200,
  loading = false,
  onConfirm,
  onClose,
}) {
  const [inputValue, setInputValue] = useState('');
  const [inputError, setInputError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setInputValue('');
      setInputError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-status-dangerText hover:opacity-90 text-white'
      : variant === 'success'
        ? 'bg-pine-700 hover:bg-pine-800 text-white'
        : 'bg-pine-700 hover:bg-pine-800 text-white';

  const iconWrapClass =
    variant === 'danger'
      ? 'bg-status-dangerBg text-status-dangerText'
      : variant === 'success'
        ? 'bg-status-paidBg text-status-paidText'
        : 'bg-pine-50 text-pine-700';

  const Icon = variant === 'success' ? CheckCircle2 : AlertTriangle;

  const handleConfirm = () => {
    if (requireInput) {
      const trimmed = inputValue.trim();
      if (!trimmed) {
        setInputError('此欄位為必填，請填寫說明');
        return;
      }
      onConfirm(trimmed);
      return;
    }
    onConfirm();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-ink/45 backdrop-blur-[2px]"
      onClick={() => !loading && onClose()}
    >
      <div
        className="w-full max-w-md bg-surface rounded-2xl border border-line shadow-panel overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconWrapClass}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-ink">{title}</h3>
                <button
                  type="button"
                  disabled={loading}
                  onClick={onClose}
                  className="text-ink-subtle hover:text-ink p-1 rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {description && (
                <p className="mt-2 text-sm text-ink-muted leading-relaxed">{description}</p>
              )}
            </div>
          </div>

          {requireInput && (
            <div className="mt-4">
              <label className="block text-sm font-medium text-ink mb-1.5">
                {inputLabel} <span className="text-status-dangerText">*</span>
              </label>
              <textarea
                rows={3}
                maxLength={inputMaxLength}
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  if (inputError) setInputError('');
                }}
                placeholder={inputPlaceholder}
                className="arch-input"
              />
              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-status-dangerText">{inputError}</span>
                <span className="text-ink-subtle font-mono tabular-nums">
                  {inputValue.length} / {inputMaxLength}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-surface-sub border-t border-line flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="arch-btn-secondary py-2"
          >
            {cancelText}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 ${confirmBtnClass}`}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
