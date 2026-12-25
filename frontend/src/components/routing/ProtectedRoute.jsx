import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth, getHomePathByRole } from '../../context/AuthContext';
import LoadingSpinner from '../common/LoadingSpinner';

/**
 * 角色路由守衛：
 * - 尚未登入導回 /login
 * - 角色不符自動導回該角色所屬首頁（嚴格隔離 ADMIN / LANDLORD / TENANT）
 */
export default function ProtectedRoute({ allowedRoles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingSpinner fullScreen text="驗證登入狀態中..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getHomePathByRole(user.role)} replace />;
  }

  return <Outlet />;
}
