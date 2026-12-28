import { formatCurrency, formatDate, formatKwh, formatPercent, formatRate } from './format';

/**
 * 產生台灣房東專用的 LINE 友善帳單明細通知文字
 */
export function formatLineBillMessage(bill) {
  if (!bill) return '';

  const sharedMeters = Array.isArray(bill.shared_meters) ? bill.shared_meters : [];
  const sharedDesc =
    sharedMeters.length > 0
      ? `（${sharedMeters
          .map((sm) => `${sm.meter_name} ${formatPercent(sm.split_ratio)}`)
          .join('、')}）`
      : '';

  const indFormula =
    bill.current_reading !== undefined && bill.prev_reading !== undefined
      ? `（${formatKwh(bill.current_reading)} − ${formatKwh(bill.prev_reading)} = ${formatKwh(
          bill.ind_kwh
        )} 度 × ${formatRate(bill.electricity_rate)} 元）`
      : '';

  const lines = [
    `【${bill.property_name || '租屋物件'} ${bill.room_number || ''} 房｜${bill.billing_month} 月結帳單】`,
    bill.tenant_name ? `親愛的 ${bill.tenant_name} 您好，本期費用明細如下：` : '本期費用明細如下：',
    `• 基本租金：${formatCurrency(bill.rent_amount)}`,
    `• 固定水費：${formatCurrency(bill.water_amount)}`,
    `• 獨立電費：${formatCurrency(bill.ind_elec_amount)}${indFormula}`,
    `• 公電分攤：${formatCurrency(bill.shared_elec_amount)}${sharedDesc}`,
    `──────────────────`,
    `本期應繳總額：${formatCurrency(bill.total_amount)}`,
    `繳費截止日期：${formatDate(bill.due_date)}`,
  ];

  if (bill.status === 'PAID') {
    lines.push(`帳單狀態：已核銷收訖（後五碼 ${bill.account_last_five || '-'}）`);
  } else {
    lines.push('請於截止日前完成轉帳，並至系統回報銀行帳號後五碼，感謝您的配合！');
  }

  return lines.join('\n');
}

/**
 * 複製文字到剪貼簿（含不支援 Clipboard API 時的降級方案）
 */
export async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) throw new Error('無法複製到剪貼簿');
  return true;
}

const STATUS_ZH = {
  PAID: '已繳費',
  VERIFYING: '查核中',
  UNPAID: '待繳費',
  OVERDUE: '已逾期',
};

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * 匯出帳單報表為 Excel 相容 CSV（附 UTF-8 BOM，避免繁體中文亂碼）
 */
export function exportBillsToCsv(bills = [], filenamePrefix = '智慧租屋帳務報表') {
  const headers = [
    '計費月份',
    '物件名稱',
    '房號',
    '承租房客',
    '基本租金(元)',
    '固定水費(元)',
    '獨立用電(度)',
    '獨立電費(元)',
    '公電分攤(元)',
    '應繳總額(元)',
    '帳單狀態',
    '繳費截止日',
    '帳號後五碼',
    '退回原因',
  ];

  const rows = bills.map((b) => [
    b.billing_month || '',
    b.property_name || '',
    b.room_number || '',
    b.tenant_name || '',
    Math.round(Number(b.rent_amount || 0)),
    Math.round(Number(b.water_amount || 0)),
    b.ind_kwh !== null && b.ind_kwh !== undefined ? Number(b.ind_kwh).toFixed(1) : '',
    Math.round(Number(b.ind_elec_amount || 0)),
    Math.round(Number(b.shared_elec_amount || 0)),
    Math.round(Number(b.total_amount || 0)),
    STATUS_ZH[b.status] || b.status || '',
    formatDate(b.due_date),
    b.account_last_five ? `'${b.account_last_five}` : '',
    b.reject_reason || '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${filenamePrefix}_${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
