import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

let toastSeq = 0;

const TOAST_STYLES = {
  success: {
    container: 'bg-white border-emerald-200 text-slate-800',
    iconWrap: 'text-emerald-600',
    Icon: CheckCircle2,
  },
  error: {
    container: 'bg-white border-rose-200 text-slate-800',
    iconWrap: 'text-rose-600',
    Icon: AlertCircle,
  },
  warning: {
    container: 'bg-white border-amber-200 text-slate-800',
    iconWrap: 'text-amber-600',
    Icon: AlertTriangle,
  },
  info: {
    container: 'bg-white border-indigo-200 text-slate-800',
    iconWrap: 'text-indigo-600',
    Icon: Info,
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (type, message, duration = 4000) => {
      if (!message) return;
      const id = ++toastSeq;
      setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
      if (duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
    },
    [dismissToast]
  );

  const value = useMemo(
    () => ({
      showToast,
      success: (msg, duration) => showToast('success', msg, duration),
      error: (msg, duration) => showToast('error', msg, duration ?? 5000),
      warning: (msg, duration) => showToast('warning', msg, duration),
      info: (msg, duration) => showToast('info', msg, duration),
    }),
    [showToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* 全域 Toast 容器 */}
      <div
        aria-live="polite"
        className="fixed top-4 right-4 z-[100] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.type] || TOAST_STYLES.info;
          const Icon = style.Icon;
          return (
            <div
              key={t.id}
              role="alert"
              className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg transition-all ${style.container}`}
            >
              <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${style.iconWrap}`} />
              <p className="text-sm font-medium leading-relaxed flex-1 break-words">
                {t.message}
              </p>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-slate-600 transition-colors p-0.5"
                aria-label="關閉通知"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast 必須在 ToastProvider 內部使用');
  }
  return ctx;
}
