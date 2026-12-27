import React, { useEffect } from 'react';
import { X, ExternalLink } from 'lucide-react';

/**
 * 電表照片燈箱放大檢視 Modal
 */
export default function ImageLightbox({ imageUrl, caption, onClose }) {
  useEffect(() => {
    if (!imageUrl) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 !mt-0 z-[90] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-w-4xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
          <p className="text-sm font-semibold text-slate-800 truncate pr-4">
            {caption || '電表抄表照片檢視'}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 px-2.5 py-1.5 rounded-lg hover:bg-indigo-50"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              另開原圖
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70"
              aria-label="關閉圖片檢視"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-4 bg-slate-900 flex items-center justify-center max-h-[80vh] overflow-auto">
          <img
            src={imageUrl}
            alt={caption || '電表照片'}
            className="max-h-[72vh] max-w-full object-contain rounded-lg"
          />
        </div>
      </div>
    </div>
  );
}
