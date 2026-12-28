import React from 'react';

/**
 * 寓見智慧租屋品牌標誌
 */
export default function BrandLogo({ variant = 'light', compact = false }) {
  const isDark = variant === 'dark';

  return (
    <div className="flex items-center gap-3 min-w-0">
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
          isDark
            ? 'bg-white/12 text-canvas ring-1 ring-white/15'
            : 'bg-pine-700 text-canvas'
        }`}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 20V9.5L12 4L20 9.5V20"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9 20V13.5H15V20"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="9.2" r="1.5" fill="#C86D3B" />
        </svg>
      </div>

      {!compact && (
        <div className="min-w-0">
          <p className={`text-sm font-bold tracking-tight truncate ${isDark ? 'text-white' : 'text-ink'}`}>
            寓見租屋
          </p>
          <p className={`text-[11px] truncate ${isDark ? 'text-pine-200/80' : 'text-ink-muted'}`}>
            獨立電表與帳務管理
          </p>
        </div>
      )}
    </div>
  );
}
