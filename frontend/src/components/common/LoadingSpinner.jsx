import React from 'react';
import { Loader2 } from 'lucide-react';

export default function LoadingSpinner({ text = '資料載入中...', fullScreen = false }) {
  if (fullScreen) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
        <p className="text-sm font-medium text-slate-500">{text}</p>
      </div>
    );
  }

  return (
    <div className="py-16 flex flex-col items-center justify-center gap-3">
      <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
      <p className="text-sm text-slate-500">{text}</p>
    </div>
  );
}
