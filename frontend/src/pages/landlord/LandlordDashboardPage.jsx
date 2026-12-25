import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DoorOpen,
  FileSignature,
  Clock,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Receipt,
  Gauge,
  Plus,
} from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import StatusBadge from '../../components/common/StatusBadge';
import { formatCurrency, formatDate } from '../../utils/format';

export default function LandlordDashboardPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    rooms: [],
    contracts: [],
    bills: [],
    sharedMeters: [],
  });

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [roomsRes, contractsRes, billsRes, smRes] = await Promise.all([
        apiClient.get('/rooms'),
        apiClient.get('/contracts'),
        apiClient.get('/bills'),
        apiClient.get('/shared-meters'),
      ]);
      setData({
        rooms: roomsRes.data?.data?.rooms || [],
        contracts: contractsRes.data?.data?.contracts || [],
        bills: billsRes.data?.data?.bills || [],
        sharedMeters: smRes.data?.data?.shared_meters || [],
      });
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入房東總覽資料'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (loading) {
    return <LoadingSpinner text="載入房東工作台總覽中..." />;
  }

  const { rooms, contracts, bills, sharedMeters } = data;
  const occupiedRooms = rooms.filter((r) => r.status === 'OCCUPIED');
  const vacantRooms = rooms.filter((r) => r.status === 'VACANT');
  const activeContracts = contracts.filter((c) => c.status === 'ACTIVE');
  const verifyingBills = bills.filter((b) => b.status === 'VERIFYING');
  const overdueBills = bills.filter((b) => b.status === 'OVERDUE');
  const unpaidBills = bills.filter((b) => b.status === 'UNPAID');

  const kpis = [
    {
      title: '房間出租概況',
      value: `${occupiedRooms.length} / ${rooms.length}`,
      sub: `空房 ${vacantRooms.length} 間・公電表 ${sharedMeters.length} 組`,
      icon: DoorOpen,
      iconClass: 'bg-sky-50 text-sky-600',
      to: '/landlord/rooms',
    },
    {
      title: '有效中合約',
      value: `${activeContracts.length}`,
      sub: `總合約紀錄 ${contracts.length} 份`,
      icon: FileSignature,
      iconClass: 'bg-emerald-50 text-emerald-600',
      to: '/landlord/contracts',
    },
    {
      title: '待核銷帳單 (查核中)',
      value: `${verifyingBills.length}`,
      sub: verifyingBills.length > 0 ? '房客已回報後五碼，請儘速確認' : '目前無待核銷帳單',
      icon: Clock,
      iconClass: 'bg-amber-50 text-amber-600',
      to: '/landlord/bills?status=VERIFYING',
    },
    {
      title: '逾期未繳帳單',
      value: `${overdueBills.length}`,
      sub: `另待繳費 ${unpaidBills.length} 筆`,
      icon: AlertTriangle,
      iconClass: overdueBills.length > 0 ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500',
      to: '/landlord/bills?status=OVERDUE',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">房東總覽工作台</h1>
          <p className="text-sm text-slate-500 mt-1">
            快速掌握房源出租狀態、公電分攤進度、待核銷匯款與逾期提醒
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
          <Link
            to="/landlord/bills"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow-sm"
          >
            <Receipt className="w-4 h-4" />
            帳單結算與核銷
          </Link>
        </div>
      </div>

      {/* 待辦提醒橫幅 */}
      {(verifyingBills.length > 0 || overdueBills.length > 0) && (
        <div className="space-y-3">
          {verifyingBills.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <Clock className="w-5 h-5 text-amber-600 shrink-0" />
                <p className="text-sm text-amber-900">
                  您有 <span className="font-bold tabular-nums">{verifyingBills.length}</span>{' '}
                  筆房客已回報轉帳後五碼的帳單等待對帳核銷。
                </p>
              </div>
              <Link
                to="/landlord/bills?status=VERIFYING"
                className="inline-flex items-center gap-1 text-sm font-semibold text-amber-800 hover:text-amber-950 shrink-0"
              >
                前往核銷 <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {overdueBills.length > 0 && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                <p className="text-sm text-rose-900">
                  您有 <span className="font-bold tabular-nums">{overdueBills.length}</span>{' '}
                  筆帳單已超過繳費截止日仍未繳費（OVERDUE）。
                </p>
              </div>
              <Link
                to="/landlord/bills?status=OVERDUE"
                className="inline-flex items-center gap-1 text-sm font-semibold text-rose-800 hover:text-rose-950 shrink-0"
              >
                檢視逾期帳單 <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* KPI 卡片 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.title}
              to={item.to}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:border-indigo-300 hover:shadow transition-all flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-500">{item.title}</p>
                  <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums">
                    {item.value}
                  </p>
                </div>
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${item.iconClass}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
                {item.sub}
              </p>
            </Link>
          );
        })}
      </div>

      {/* 雙欄待辦與快速作業 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 待核銷帳單清單 */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">待核銷匯款帳單</h2>
            <Link
              to="/landlord/bills"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              查看全部帳單 →
            </Link>
          </div>
          {verifyingBills.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              目前沒有等待對帳核銷的帳單
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {verifyingBills.slice(0, 5).map((b) => (
                <div key={b.bill_id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900">
                        {b.property_name} {b.room_number}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">{b.billing_month}</span>
                      <StatusBadge status="VERIFYING" />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      房客：{b.tenant_name} ・ 帳號後五碼：
                      <span className="font-bold text-amber-700 tabular-nums ml-1">
                        {b.account_last_five || '-'}
                      </span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-sm text-slate-900 tabular-nums">
                      {formatCurrency(b.total_amount)}
                    </p>
                    <Link
                      to="/landlord/bills?status=VERIFYING"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      前往審核
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 空房與快速引導 */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">目前空房與快速操作</h2>
            <Link
              to="/landlord/rooms"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              管理所有房間 →
            </Link>
          </div>
          {vacantRooms.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-500">
                {rooms.length === 0
                  ? '您尚未建立任何房間，請先建立公用電表與房間。'
                  : '目前所有房間皆已出租！'}
              </p>
              <div className="flex items-center justify-center gap-2">
                <Link
                  to="/landlord/shared-meters"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Gauge className="w-3.5 h-3.5" />
                  管理公用電表
                </Link>
                <Link
                  to="/landlord/rooms"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增房間
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {vacantRooms.slice(0, 5).map((r) => (
                <div key={r.room_id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900">
                        {r.property_name} {r.room_number}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      月租 {formatCurrency(r.base_rent)}・電價 {Number(r.electricity_rate).toFixed(2)} 元/度
                    </p>
                  </div>
                  <Link
                    to="/landlord/contracts"
                    className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 shrink-0"
                  >
                    建立租約
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 最近一筆逾期帳單摘要（如有） */}
      {overdueBills.length > 0 && (
        <div className="bg-white rounded-xl border border-rose-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-rose-50/70 border-b border-rose-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-rose-900">逾期未繳帳單清單</h2>
            <Link
              to="/landlord/bills?status=OVERDUE"
              className="text-xs font-semibold text-rose-700 hover:text-rose-900"
            >
              全部逾期帳單 →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {overdueBills.slice(0, 4).map((b) => (
              <div key={b.bill_id} className="px-5 py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <span className="font-semibold text-slate-900">
                    {b.property_name} {b.room_number}
                  </span>
                  <span className="text-xs text-slate-500 ml-2">
                    {b.billing_month}・房客：{b.tenant_name}・截止日 {formatDate(b.due_date)}
                  </span>
                </div>
                <span className="font-bold text-rose-700 tabular-nums">
                  {formatCurrency(b.total_amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
