import React, { useEffect, useState } from 'react';
import {
  X,
  Zap,
  Droplets,
  Home,
  Users,
  Image as ImageIcon,
  AlertTriangle,
  CreditCard,
  Printer,
  Copy,
  Check,
} from 'lucide-react';
import StatusBadge from './StatusBadge';
import { useToast } from '../../context/ToastContext';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatKwh,
  formatPercent,
  formatRate,
} from '../../utils/format';
import { copyTextToClipboard, formatLineBillMessage } from '../../utils/export';

const STAMP_CONFIG = {
  PAID: {
    top: 'PAID 已收訖',
    className: 'border-status-paidText text-status-paidText bg-status-paidBg/50',
  },
  OVERDUE: {
    top: 'OVERDUE 已逾期',
    className: 'border-status-dangerText text-status-dangerText bg-status-dangerBg/50',
  },
  VERIFYING: {
    top: 'VERIFYING 查核中',
    className: 'border-status-warnText text-status-warnText bg-status-warnBg/50',
  },
};

/**
 * 正式月結租屋電子對帳單視窗（支援列印/另存 PDF、一鍵複製 LINE 通知與照片佐證）
 */
export default function BillDetailModal({ bill, onClose, onPreviewImage }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [bill?.bill_id]);

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-statement');
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  if (!bill) return null;

  const sharedMeters = Array.isArray(bill.shared_meters) ? bill.shared_meters : [];
  const stamp = STAMP_CONFIG[bill.status];

  const handleCopyLine = async () => {
    try {
      const text = formatLineBillMessage(bill);
      await copyTextToClipboard(text);
      setCopied(true);
      toast.success('已複製帳單明細文字，可直接貼上發送給房客');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('無法存取剪貼簿，請手動選取複製');
    }
  };

  const handlePrint = () => {
    document.body.classList.add('printing-statement');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-ink/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="printable-statement w-full max-w-2xl bg-surface rounded-2xl border border-line shadow-panel overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 對帳單頁首 */}
        <div className="px-6 py-5 border-b border-line bg-surface-sub flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="font-display text-xl font-bold text-ink">
                {bill.billing_month} 月結租屋電子對帳單
              </h3>
              <StatusBadge status={bill.status} />
            </div>
            <p className="text-xs text-ink-muted mt-1.5">
              {bill.property_name} {bill.room_number} 號房
              {bill.tenant_name ? `，承租人 ${bill.tenant_name}` : ''}
              {`，繳費截止日 ${formatDate(bill.due_date)}`}
            </p>
          </div>

          <div className="flex items-start gap-3 shrink-0">
            {stamp && (
              <div
                className={`hidden sm:block px-3 py-1.5 rounded-xl border-2 border-dashed text-center -rotate-6 select-none ${stamp.className}`}
              >
                <p className="text-[11px] font-extrabold tracking-widest">{stamp.top}</p>
                {bill.account_last_five && (
                  <p className="text-[10px] font-mono font-bold mt-0.5">
                    末五碼 {bill.account_last_five}
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="no-print p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-line/50 transition-colors"
              aria-label="關閉視窗"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 內容捲動區 */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* 退回原因提醒 */}
          {bill.reject_reason && (
            <div className="p-3.5 rounded-xl bg-status-dangerBg border border-status-dangerBorder flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-status-dangerText shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-bold text-status-dangerText">房東退回繳費回報原因</p>
                <p className="text-ink mt-0.5">{bill.reject_reason}</p>
              </div>
            </div>
          )}

          {/* 費用拆解表 */}
          <div className="rounded-xl border border-line overflow-hidden">
            <div className="px-4 py-2.5 bg-surface-sub border-b border-line text-xs font-bold text-ink-muted tracking-wider">
              帳單費用計算公式明細
            </div>
            <div className="divide-y divide-line text-sm">
              {/* 基本租金 */}
              <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Home className="w-4 h-4 text-pine-700" />
                  <div>
                    <p className="font-semibold text-ink">每月基本租金</p>
                    <p className="text-xs text-ink-muted">依合約房間固定月租</p>
                  </div>
                </div>
                <span className="font-mono font-bold text-ink tabular-nums text-right">
                  {formatCurrency(bill.rent_amount)}
                </span>
              </div>

              {/* 固定水費 */}
              <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Droplets className="w-4 h-4 text-status-infoText" />
                  <div>
                    <p className="font-semibold text-ink">每月固定水費</p>
                    <p className="text-xs text-ink-muted">依房間設定固定收取</p>
                  </div>
                </div>
                <span className="font-mono font-bold text-ink tabular-nums text-right">
                  {formatCurrency(bill.water_amount)}
                </span>
              </div>

              {/* 獨立電費公式拆解 */}
              <div className="px-4 py-3.5 flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <Zap className="w-4 h-4 text-terracotta-500 mt-0.5" />
                  <div>
                    <p className="font-semibold text-ink">獨立電表電費</p>
                    <p className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                      (本期 {formatKwh(bill.current_reading)} − 上期 {formatKwh(bill.prev_reading)}){' '}
                      ={' '}
                      <span className="font-bold text-ink">{formatKwh(bill.ind_kwh)} 度</span> ×{' '}
                      {formatRate(bill.electricity_rate)} 元/度（四捨五入至整數）
                    </p>
                  </div>
                </div>
                <span className="font-mono font-bold text-ink tabular-nums text-right shrink-0">
                  {formatCurrency(bill.ind_elec_amount)}
                </span>
              </div>

              {/* 公電分攤公式拆解 */}
              <div className="px-4 py-3.5 flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <Users className="w-4 h-4 text-ochre-600 mt-0.5" />
                  <div>
                    <p className="font-semibold text-ink">公用電表分攤電費</p>
                    {sharedMeters.length > 0 ? (
                      <div className="mt-1 space-y-1.5">
                        <p className="text-xs text-ink-muted">
                          公式：各公電表總用電 × 單價 × 本房分攤比例（四捨五入至整數）
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {sharedMeters.map((sm) => (
                            <span
                              key={sm.shared_meter_id}
                              className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-pine-50 text-pine-800 border border-pine-100 text-xs font-mono tabular-nums"
                            >
                              {sm.meter_name}（{formatPercent(sm.split_ratio)}）
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-ink-muted mt-0.5">此房間無綁定公用電表</p>
                    )}
                  </div>
                </div>
                <span className="font-mono font-bold text-ink tabular-nums text-right shrink-0">
                  {formatCurrency(bill.shared_elec_amount)}
                </span>
              </div>

              {/* 應繳總額 */}
              <div className="px-4 py-4 bg-pine-50 flex items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-pine-900">本期應繳總金額</p>
                  <p className="text-xs text-pine-700 font-mono tabular-nums">
                    繳費截止日：{formatDate(bill.due_date)}
                  </p>
                </div>
                <span className="text-2xl font-extrabold font-mono text-pine-800 tabular-nums text-right">
                  {formatCurrency(bill.total_amount)}
                </span>
              </div>
            </div>
          </div>

          {/* 匯款回報與核銷紀錄 */}
          {(bill.account_last_five || bill.paid_at || bill.verified_at) && (
            <div className="rounded-xl border border-line p-4 bg-surface-sub space-y-2.5 text-sm">
              <div className="flex items-center gap-2 font-bold text-ink">
                <CreditCard className="w-4 h-4 text-pine-700" />
                匯款與核銷紀錄
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-ink-muted block">匯款帳號後五碼</span>
                  <span className="font-mono font-bold text-ink text-sm tabular-nums">
                    {bill.account_last_five || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">房客回報轉帳時間</span>
                  <span className="font-mono font-medium text-ink tabular-nums">
                    {formatDateTime(bill.paid_at)}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">房東核銷時間</span>
                  <span className="font-mono font-medium text-ink tabular-nums">
                    {formatDateTime(bill.verified_at)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 當期電表抄表照片佐證 */}
          {bill.reading_photo_url && (
            <div className="rounded-xl border border-line p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <ImageIcon className="w-4 h-4 text-pine-700" />
                  本期電表抄表照片佐證
                </div>
                <span className="text-xs text-ink-muted font-mono tabular-nums">
                  抄表時間：{formatDateTime(bill.reading_recorded_at)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onPreviewImage?.(
                    bill.reading_photo_url,
                    `${bill.property_name} ${bill.room_number}｜${bill.billing_month} 電表度數 ${formatKwh(
                      bill.current_reading
                    )} 度`
                  )
                }
                className="group relative block w-full overflow-hidden rounded-xl border border-line bg-surface-sub"
              >
                <img
                  src={bill.reading_photo_url}
                  alt="電表抄表照片"
                  className="w-full max-h-56 object-contain mx-auto group-hover:scale-[1.01] transition-transform"
                />
                <span className="no-print absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-pine-900/80 text-white text-xs font-medium">
                  點擊放大檢視
                </span>
              </button>
            </div>
          )}
        </div>

        {/* 底部實務神器操作列（LINE 複製 + 列印 PDF + 關閉） */}
        <div className="no-print px-6 py-4 bg-surface-sub border-t border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLine}
              className="arch-btn-secondary py-2 text-xs"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-status-paidText" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-pine-700" />
              )}
              {copied ? '已複製明細' : '複製帳單明細'}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="arch-btn-secondary py-2 text-xs"
            >
              <Printer className="w-3.5 h-3.5 text-pine-700" />
              列印 / 另存 PDF
            </button>
          </div>

          <button type="button" onClick={onClose} className="arch-btn-primary py-2 text-xs">
            關閉明細
          </button>
        </div>
      </div>
    </div>
  );
}
