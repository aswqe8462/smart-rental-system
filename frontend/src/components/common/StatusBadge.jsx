import React from 'react';

const STATUS_CONFIG = {
  // 帳單狀態
  PAID: {
    label: '已繳費',
    classes: 'bg-status-paidBg text-status-paidText border-status-paidBorder',
    dot: 'bg-status-paidText',
  },
  VERIFYING: {
    label: '查核中',
    classes: 'bg-status-warnBg text-status-warnText border-status-warnBorder',
    dot: 'bg-status-warnText',
  },
  OVERDUE: {
    label: '已逾期',
    classes: 'bg-status-dangerBg text-status-dangerText border-status-dangerBorder',
    dot: 'bg-status-dangerText',
  },
  UNPAID: {
    label: '待繳費',
    classes: 'bg-terracotta-50 text-terracotta-700 border-terracotta-200',
    dot: 'bg-terracotta-500',
  },
  // 房間狀態
  VACANT: {
    label: '空房',
    classes: 'bg-status-paidBg text-status-paidText border-status-paidBorder',
    dot: 'bg-status-paidText',
  },
  OCCUPIED: {
    label: '出租中',
    classes: 'bg-status-infoBg text-status-infoText border-status-infoBorder',
    dot: 'bg-status-infoText',
  },
  MAINTENANCE: {
    label: '維修中',
    classes: 'bg-surface-sub text-ink-muted border-line-strong',
    dot: 'bg-ink-subtle',
  },
  // 合約狀態
  ACTIVE: {
    label: '有效中',
    classes: 'bg-status-paidBg text-status-paidText border-status-paidBorder',
    dot: 'bg-status-paidText',
  },
  EXPIRED: {
    label: '已到期',
    classes: 'bg-surface-sub text-ink-muted border-line-strong',
    dot: 'bg-ink-subtle',
  },
  TERMINATED: {
    label: '已解約',
    classes: 'bg-status-dangerBg text-status-dangerText border-status-dangerBorder',
    dot: 'bg-status-dangerText',
  },
  // 帳號狀態
  ACCOUNT_ACTIVE: {
    label: '啟用中',
    classes: 'bg-status-paidBg text-status-paidText border-status-paidBorder',
    dot: 'bg-status-paidText',
  },
  ACCOUNT_INACTIVE: {
    label: '已停權',
    classes: 'bg-status-dangerBg text-status-dangerText border-status-dangerBorder',
    dot: 'bg-status-dangerText',
  },
  // 角色標籤
  ADMIN: {
    label: '系統管理員',
    classes: 'bg-pine-50 text-pine-700 border-pine-200',
    dot: 'bg-pine-700',
  },
  LANDLORD: {
    label: '房東',
    classes: 'bg-terracotta-50 text-terracotta-700 border-terracotta-200',
    dot: 'bg-terracotta-500',
  },
  TENANT: {
    label: '房客',
    classes: 'bg-surface-sub text-ink border-line-strong',
    dot: 'bg-ink-muted',
  },
};

export default function StatusBadge({ status, customLabel }) {
  const cfg = STATUS_CONFIG[status] || {
    label: status || '-',
    classes: 'bg-surface-sub text-ink-muted border-line-strong',
    dot: 'bg-ink-subtle',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cfg.classes}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} />
      {customLabel || cfg.label}
    </span>
  );
}
