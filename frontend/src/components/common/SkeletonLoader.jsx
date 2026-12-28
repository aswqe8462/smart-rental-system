import React from 'react';

export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-3.5 w-32 rounded-md bg-line" />
          <div className="h-7 w-52 rounded-lg bg-line-strong/80" />
        </div>
        <div className="flex gap-2.5">
          <div className="h-10 w-24 rounded-xl bg-line" />
          <div className="h-10 w-36 rounded-xl bg-line-strong/80" />
        </div>
      </div>

      <div className="arch-card p-5 space-y-3">
        <div className="h-4 w-40 rounded bg-line" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="h-14 rounded-xl bg-surface-sub" />
          <div className="h-14 rounded-xl bg-surface-sub" />
          <div className="h-14 rounded-xl bg-surface-sub" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="arch-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-24 rounded bg-line" />
              <div className="h-6 w-14 rounded-full bg-surface-sub" />
            </div>
            <div className="h-8 w-28 rounded-lg bg-line-strong/70" />
            <div className="h-3 w-36 rounded bg-surface-sub" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 arch-card p-6 h-72 bg-surface" />
        <div className="lg:col-span-5 arch-card p-6 h-72 bg-surface" />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="arch-card overflow-hidden animate-pulse">
      <div className="px-5 py-3.5 bg-surface-sub border-b border-line">
        <div className="h-3.5 w-28 rounded bg-line-strong/70" />
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="px-5 py-4 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-4 w-40 rounded bg-line" />
              <div className="h-3 w-28 rounded bg-surface-sub" />
            </div>
            <div className="h-6 w-16 rounded-full bg-surface-sub" />
            <div className="h-4 w-24 rounded bg-line" />
            <div className="h-8 w-20 rounded-lg bg-surface-sub" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 animate-pulse">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="arch-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-surface-sub" />
              <div className="space-y-2">
                <div className="h-4 w-24 rounded bg-line" />
                <div className="h-3 w-16 rounded bg-surface-sub" />
              </div>
            </div>
            <div className="h-6 w-16 rounded-full bg-surface-sub" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="h-12 rounded-xl bg-surface-sub" />
            <div className="h-12 rounded-xl bg-surface-sub" />
            <div className="h-12 rounded-xl bg-surface-sub" />
          </div>
          <div className="h-2.5 w-full rounded-full bg-surface-sub" />
        </div>
      ))}
    </div>
  );
}
