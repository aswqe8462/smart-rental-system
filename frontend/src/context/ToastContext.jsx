import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

let toastSeq = 0;

const TOAST_STYLES = {
  success: {
    container: 'bg-surface border-status-paidBorder text-ink',
    iconWrap: 'text-status-paidText',
    accent: 'bg-status-paidText',
    Icon: CheckCircle2,
  },
  error: {
    container: 'bg-surface border-status-dangerBorder text-ink',
    iconWrap: 'text-status-dangerText',
    accent: 'bg-status-dangerText',
    Icon: AlertCircle,
  },
  warning: {
    container: 'bg-surface border-status-warnBorder text-ink',
    iconWrap: 'text-status-warnText',
    accent: 'bg-status-warnText',
    Icon: AlertTriangle,
  },
  info: {
    container: 'bg-surface border-pine-200 text-ink',
    iconWrap: 'text-pine-700',
    accent: 'bg-pine-700',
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
        className="fixed top-4 right-4 z-[100] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none no-print"
      >
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.type] || TOAST_STYLES.info;
          const Icon = style.Icon;
          return (
            <div
              key={t.id}
              role="alert"
              className={`pointer-events-auto relative overflow-hidden flex items-start gap-3 pl-4 pr-3.5 py-3.5 rounded-2xl border shadow-panel animate-fade-up ${style.container}`}
            >
              <span className={`absolute left-0 top-0 bottom-0 w-1 ${style.accent}`} />
              <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${style.iconWrap}`} />
              <p className="text-sm font-medium leading-relaxed flex-1 break-words">
                {t.message}
              </p>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-ink-subtle hover:text-ink transition-colors p-0.5"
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
