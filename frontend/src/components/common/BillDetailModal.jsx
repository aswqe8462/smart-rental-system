import React from 'react';
import { X, Zap, Droplets, Home, Users, Image as ImageIcon, AlertTriangle, CreditCard } from 'lucide-react';
import StatusBadge from './StatusBadge';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatKwh,
  formatPercent,
  formatRate,
} from '../../utils/format';

/**
 * 帳單計算公式明細與抄表照片佐證視窗（房東與房客共用）
 */
export default function BillDetailModal({ bill, onClose, onPreviewImage }) {
  if (!bill) return null;

  const sharedMeters = Array.isArray(bill.shared_meters) ? bill.shared_meters : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部標題 */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-lg font-bold text-slate-900">
                {bill.billing_month} 月結帳單明細
              </h3>
              <StatusBadge status={bill.status} />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {bill.property_name} ・ {bill.room_number} 號房
              {bill.tenant_name ? ` ・ 房客：${bill.tenant_name}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
            aria-label="關閉視窗"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 內容捲動區 */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* 退回原因或逾期警告 */}
          {bill.reject_reason && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-rose-800">房東退回繳費回報原因</p>
                <p className="text-rose-700 mt-0.5">{bill.reject_reason}</p>
              </div>
            </div>
          )}

          {/* 費用拆解表 */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
              帳單費用計算公式明細
            </div>
            <div className="divide-y divide-slate-100 text-sm">
              {/* 基本租金 */}
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Home className="w-4 h-4 text-slate-400" />
                  <div>
                    <p className="font-medium text-slate-800">每月基本租金</p>
                    <p className="text-xs text-slate-500">依合約房間固定月租</p>
                  </div>
                </div>
                <span className="font-semibold text-slate-900 tabular-nums text-right">
                  {formatCurrency(bill.rent_amount)}
                </span>
              </div>

              {/* 固定水費 */}
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Droplets className="w-4 h-4 text-sky-500" />
                  <div>
                    <p className="font-medium text-slate-800">每月固定水費</p>
                    <p className="text-xs text-slate-500">依房間設定固定收取</p>
                  </div>
                </div>
                <span className="font-semibold text-slate-900 tabular-nums text-right">
                  {formatCurrency(bill.water_amount)}
                </span>
              </div>

              {/* 獨立電費公式拆解 */}
              <div className="px-4 py-3 flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <Zap className="w-4 h-4 text-amber-500 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-800">獨立電表電費</p>
                    <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                      公式：(本期 {formatKwh(bill.current_reading)} 度 − 上期{' '}
                      {formatKwh(bill.prev_reading)} 度) ={' '}
                      <span className="font-semibold text-slate-700">
                        {formatKwh(bill.ind_kwh)} 度
                      </span>{' '}
                      × {formatRate(bill.electricity_rate)} 元/度（四捨五入至整數）
                    </p>
                  </div>
                </div>
                <span className="font-semibold text-slate-900 tabular-nums text-right shrink-0">
                  {formatCurrency(bill.ind_elec_amount)}
                </span>
              </div>

              {/* 公電分攤公式拆解 */}
              <div className="px-4 py-3 flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <Users className="w-4 h-4 text-indigo-500 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-800">公用電表分攤電費</p>
                    {sharedMeters.length > 0 ? (
                      <div className="mt-1 space-y-1">
                        <p className="text-xs text-slate-500">
                          公式：各公電表總用電 × 單價 × 本房分攤比例（四捨五入至整數）
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {sharedMeters.map((sm) => (
                            <span
                              key={sm.shared_meter_id}
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-xs tabular-nums"
                            >
                              {sm.meter_name}（分攤 {formatPercent(sm.split_ratio)}）
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 mt-0.5">此房間無綁定公用電表</p>
                    )}
                  </div>
                </div>
                <span className="font-semibold text-slate-900 tabular-nums text-right shrink-0">
                  {formatCurrency(bill.shared_elec_amount)}
                </span>
              </div>

              {/* 應繳總額 */}
              <div className="px-4 py-3.5 bg-indigo-50/70 flex items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-slate-900">本期應繳總金額</p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    繳費截止日：{formatDate(bill.due_date)}
                  </p>
                </div>
                <span className="text-xl font-extrabold text-indigo-700 tabular-nums text-right">
                  {formatCurrency(bill.total_amount)}
                </span>
              </div>
            </div>
          </div>

          {/* 匯款回報與核銷紀錄 */}
          {(bill.account_last_five || bill.paid_at || bill.verified_at) && (
            <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/60 space-y-2 text-sm">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <CreditCard className="w-4 h-4 text-indigo-600" />
                匯款與核銷紀錄
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                <div>
                  <span className="text-slate-500 block">匯款帳號後五碼</span>
                  <span className="font-bold text-slate-900 text-sm tabular-nums">
                    {bill.account_last_five || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">房客回報轉帳時間</span>
                  <span className="font-medium text-slate-800 tabular-nums">
                    {formatDateTime(bill.paid_at)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">房東核銷時間</span>
                  <span className="font-medium text-slate-800 tabular-nums">
                    {formatDateTime(bill.verified_at)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 當期電表抄表照片佐證 */}
          {bill.reading_photo_url && (
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <ImageIcon className="w-4 h-4 text-indigo-600" />
                  本期電表抄表照片佐證
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  抄表時間：{formatDateTime(bill.reading_recorded_at)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onPreviewImage?.(
                    bill.reading_photo_url,
                    `${bill.property_name} ${bill.room_number}｜${bill.billing_month} 電表度數 ${formatKwh(bill.current_reading)} 度`
                  )
                }
                className="group relative block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
              >
                <img
                  src={bill.reading_photo_url}
                  alt="電表抄表照片"
                  className="w-full max-h-56 object-contain mx-auto group-hover:scale-[1.01] transition-transform"
                />
                <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-md bg-slate-900/75 text-white text-xs font-medium">
                  點擊放大檢視
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
          >
            關閉明細
          </button>
        </div>
      </div>
    </div>
  );
}
