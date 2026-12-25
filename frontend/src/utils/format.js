/**
 * 格式化新台幣金額 (NT$ 8,850)
 */
export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return 'NT$ 0';
  const num = Number(value);
  if (!Number.isFinite(num)) return 'NT$ 0';
  return `NT$ ${Math.round(num).toLocaleString('zh-TW')}`;
}

/**
 * 格式化電表度數 (1,350.5)
 */
export function formatKwh(value, digits = 1) {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return num.toLocaleString('zh-TW', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * 格式化電費單價 (5.00)
 */
export function formatRate(value) {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return num.toFixed(2);
}

/**
 * 格式化分攤比例 (0.2500 -> 25.00%)
 */
export function formatPercent(ratio) {
  if (ratio === null || ratio === undefined || ratio === '') return '0.00%';
  const num = Number(ratio);
  if (!Number.isFinite(num)) return '0.00%';
  return `${(num * 100).toFixed(2)}%`;
}

/**
 * 格式化日期 (YYYY-MM-DD)
 */
export function formatDate(value) {
  if (!value) return '-';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(dt)
    .replace(/\//g, '-');
}

/**
 * 格式化台灣時區完整日期時間
 */
export function formatDateTime(value) {
  if (!value) return '-';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(dt)
    .replace(/\//g, '-');
}

/**
 * 取得台灣時區當前月份 (YYYY-MM)
 */
export function getCurrentBillingMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  return `${y}-${m}`;
}

/**
 * 取得台灣時區當前日期 (YYYY-MM-DD)
 */
export function getTodayDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
