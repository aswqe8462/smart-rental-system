import React, { useCallback, useEffect, useState } from 'react';
import { Search, RefreshCw, ShieldAlert, UserCheck, UserX, Users } from 'lucide-react';
import apiClient, { getErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/common/StatusBadge';
import { TableSkeleton } from '../../components/common/SkeletonLoader';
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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-ink">
            使用者帳號管理
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            篩選全平台使用者並控制帳號啟用或停權狀態（停權帳號將無法登入系統）
          </p>
        </div>
        <button
          type="button"
          onClick={fetchUsers}
          className="arch-btn-secondary self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          重新整理
        </button>
      </div>

      {/* 篩選列 */}
      <div className="arch-card p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
              placeholder="搜尋姓名、電子信箱或手機號碼..."
              className="arch-input pl-10 py-2"
            />
          </div>
          <select
            value={filters.role}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, role: e.target.value }));
            }}
            className="arch-input py-2"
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
            className="arch-input py-2"
          >
            <option value="">全部狀態</option>
            <option value="true">啟用中</option>
            <option value="false">已停權</option>
          </select>
        </div>
      </div>

      {/* 使用者清單 */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="查無符合條件的使用者"
          description="請嘗試調整搜尋關鍵字、角色或狀態篩選條件。"
          actionLabel="清除篩選"
          onAction={() => setFilters({ role: '', is_active: '', search: '' })}
        />
      ) : (
        <div className="arch-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line bg-surface-sub flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-muted">
              共 <span className="font-mono tabular-nums text-ink">{users.length}</span> 位使用者
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-sub text-ink-muted text-xs uppercase border-b border-line">
                <tr>
                  <th className="px-5 py-3 font-semibold">使用者</th>
                  <th className="px-5 py-3 font-semibold">手機號碼</th>
                  <th className="px-5 py-3 font-semibold">角色</th>
                  <th className="px-5 py-3 font-semibold">狀態</th>
                  <th className="px-5 py-3 font-semibold">註冊時間</th>
                  <th className="px-5 py-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => {
                  const isSelf = u.user_id === currentUser?.user_id;
                  return (
                    <tr key={u.user_id} className="hover:bg-surface-sub/60 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-pine-50 text-pine-700 border border-pine-100 flex items-center justify-center text-xs font-bold shrink-0">
                            {(u.full_name || 'U').slice(0, 1)}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-ink">{u.full_name}</span>
                              {isSelf && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded bg-pine-100 text-pine-800 font-semibold">
                                  本人
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-ink-muted">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-ink font-mono tabular-nums whitespace-nowrap">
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
                      <td className="px-5 py-3.5 text-ink-muted text-xs font-mono tabular-nums whitespace-nowrap">
                        {formatDateTime(u.created_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isSelf ? (
                          <span className="inline-flex items-center gap-1 text-xs text-ink-subtle">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            不可停用自己
                          </span>
                        ) : u.is_active ? (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget(u)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-status-dangerBorder bg-status-dangerBg text-status-dangerText text-xs font-semibold hover:opacity-85 transition-opacity"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            停用帳號
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget(u)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-status-paidBorder bg-status-paidBg text-status-paidText text-xs font-semibold hover:opacity-85 transition-opacity"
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
