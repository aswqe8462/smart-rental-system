import React from 'react';

const STATUS_CONFIG = {
  // 帳單狀態
  PAID: {
    label: '已繳費',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  VERIFYING: {
    label: '查核中',
    classes: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  OVERDUE: {
    label: '已逾期',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  UNPAID: {
    label: '待繳費',
    classes: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  // 房間狀態
  VACANT: {
    label: '空房',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  OCCUPIED: {
    label: '出租中',
    classes: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  MAINTENANCE: {
    label: '維修中',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  // 合約狀態
  ACTIVE: {
    label: '有效中',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  EXPIRED: {
    label: '已到期',
    classes: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  TERMINATED: {
    label: '已解約',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  // 帳號狀態
  ACCOUNT_ACTIVE: {
    label: '啟用中',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ACCOUNT_INACTIVE: {
    label: '已停權',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  // 角色標籤
  ADMIN: {
    label: '系統管理員',
    classes: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  LANDLORD: {
    label: '房東',
    classes: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  TENANT: {
    label: '房客',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export default function StatusBadge({ status, customLabel }) {
  const cfg = STATUS_CONFIG[status] || {
    label: status || '-',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cfg.classes}`}
    >
      {customLabel || cfg.label}
    </span>
  );
}
