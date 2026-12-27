import React, { useEffect, useState } from 'react';
import { AlertTriangle, X, Loader2 } from 'lucide-react';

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
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : variant === 'success'
        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
        : 'bg-indigo-600 hover:bg-indigo-700 text-white';

  const iconWrapClass =
    variant === 'danger'
      ? 'bg-rose-50 text-rose-600'
      : variant === 'success'
        ? 'bg-emerald-50 text-emerald-600'
        : 'bg-indigo-50 text-indigo-600';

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
      className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      onClick={() => !loading && onClose()}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconWrapClass}`}>
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">{title}</h3>
                <button
                  type="button"
                  disabled={loading}
                  onClick={onClose}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {description && (
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{description}</p>
              )}
            </div>
          </div>

          {requireInput && (
            <div className="mt-4">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                {inputLabel} <span className="text-rose-500">*</span>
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
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-rose-600">{inputError}</span>
                <span className="text-slate-400 tabular-nums">
                  {inputValue.length} / {inputMaxLength}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 ${confirmBtnClass}`}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
