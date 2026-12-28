import React from 'react';
import { Inbox } from 'lucide-react';

export default function EmptyState({
  icon: Icon = Inbox,
  title = '目前尚無資料',
  description = '',
  actionLabel,
  onAction,
}) {
  return (
    <div className="arch-card py-14 px-6 text-center">
      <div className="w-12 h-12 rounded-2xl bg-surface-sub border border-line text-pine-700 flex items-center justify-center mx-auto mb-4">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-base font-bold text-ink">{title}</h3>
      {description && (
        <p className="mt-1.5 text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 arch-btn-primary"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
