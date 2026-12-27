import React, { useCallback, useEffect, useState } from 'react';
import { Search, RefreshCw, ShieldAlert, UserCheck, UserX, Users } from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/common/StatusBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import ConfirmModal from '../../components/common/ConfirmModal';
import { formatDateTime } from '../../utils/format';

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    role: '',
    is_active: '',
    search: '',
  });
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [updating, setUpdating] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.role) params.role = filters.role;
      if (filters.is_active !== '') params.is_active = filters.is_active;
      if (filters.search.trim()) params.search = filters.search.trim();

      const res = await apiClient.get('/admin/users', { params });
      setUsers(res.data?.data?.users || []);
    } catch (err) {
      toast.error(getErrorMessage(err, '無法載入使用者列表'));
    } finally {
      setLoading(false);
    }
  }, [filters.role, filters.is_active, filters.search, toast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleToggleStatus = async () => {
    if (!confirmTarget) return;
    const nextActive = !confirmTarget.is_active;
    setUpdating(true);
    try {
      const res = await apiClient.patch(`/admin/users/${confirmTarget.user_id}/status`, {
        is_active: nextActive,
      });
      toast.success(res.data?.message || `已${nextActive ? '啟用' : '停用'}帳號`);
      setConfirmTarget(null);
      await fetchUsers();
    } catch (err) {
      toast.error(getErrorMessage(err, '更新帳號狀態失敗'));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">使用者帳號管理</h1>
          <p className="text-sm text-slate-500 mt-1">
            篩選全平台使用者並控制帳號啟用或停權狀態（停權帳號將無法登入系統）
          </p>
        </div>
        <button
          type="button"
          onClick={fetchUsers}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          重新整理
        </button>
      </div>

      {/* 篩選列 */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
              placeholder="搜尋姓名、電子信箱或手機號碼..."
              className="w-full pl-10 pr-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={filters.role}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, role: e.target.value }));
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">全部角色</option>
            <option value="ADMIN">系統管理員</option>
            <option value="LANDLORD">房東</option>
            <option value="TENANT">房客</option>
          </select>
          <select
            value={filters.is_active}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, is_active: e.target.value }));
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">全部狀態</option>
            <option value="true">啟用中</option>
            <option value="false">已停權</option>
          </select>
        </div>
      </div>

      {/* 使用者清單 */}
      {loading ? (
        <LoadingSpinner text="載入使用者清單中..." />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="查無符合條件的使用者"
          description="請嘗試調整搜尋關鍵字、角色或狀態篩選條件。"
          actionLabel="清除篩選"
          onAction={() => setFilters({ role: '', is_active: '', search: '' })}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              共 <span className="tabular-nums text-slate-900">{users.length}</span> 位使用者
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">使用者</th>
                  <th className="px-5 py-3 font-semibold">手機號碼</th>
                  <th className="px-5 py-3 font-semibold">角色</th>
                  <th className="px-5 py-3 font-semibold">狀態</th>
                  <th className="px-5 py-3 font-semibold">註冊時間</th>
                  <th className="px-5 py-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.user_id === currentUser?.user_id;
                  return (
                    <tr key={u.user_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{u.full_name}</span>
                          {isSelf && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-semibold">
                              本人
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{u.email}</p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                        {u.phone}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <StatusBadge status={u.role} />
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <StatusBadge
                          status={u.is_active ? 'ACCOUNT_ACTIVE' : 'ACCOUNT_INACTIVE'}
                        />
                      </td>
                      <td className="px-5 py-3.5 text-slate-500 text-xs tabular-nums whitespace-nowrap">
                        {formatDateTime(u.created_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isSelf ? (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            不可停用自己
                          </span>
                        ) : u.is_active ? (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget(u)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 transition-colors"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            停用帳號
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget(u)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            恢復啟用
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmTarget)}
        variant={confirmTarget?.is_active ? 'danger' : 'success'}
        title={confirmTarget?.is_active ? '確認停用此帳號？' : '確認恢復啟用此帳號？'}
        description={
          confirmTarget?.is_active
            ? `停用「${confirmTarget?.full_name} (${confirmTarget?.email})」後，該使用者將立即被阻擋登入系統（HTTP 403）。`
            : `確定要重新啟用「${confirmTarget?.full_name} (${confirmTarget?.email})」的登入權限嗎？`
        }
        confirmText={confirmTarget?.is_active ? '確認停用' : '確認啟用'}
        loading={updating}
        onConfirm={handleToggleStatus}
        onClose={() => setConfirmTarget(null)}
      />
    </div>
  );
}
