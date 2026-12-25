import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth, getHomePathByRole } from './context/AuthContext';
import ProtectedRoute from './components/routing/ProtectedRoute';
import DashboardLayout from './components/layout/DashboardLayout';
import LoadingSpinner from './components/common/LoadingSpinner';

import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import LandlordDashboardPage from './pages/landlord/LandlordDashboardPage';
import LandlordSharedMetersPage from './pages/landlord/LandlordSharedMetersPage';
import LandlordRoomsPage from './pages/landlord/LandlordRoomsPage';
import LandlordContractsPage from './pages/landlord/LandlordContractsPage';
import LandlordMeterReadingsPage from './pages/landlord/LandlordMeterReadingsPage';
import LandlordBillsPage from './pages/landlord/LandlordBillsPage';
import TenantDashboardPage from './pages/tenant/TenantDashboardPage';
import TenantMeterReadingPage from './pages/tenant/TenantMeterReadingPage';
import TenantBillsPage from './pages/tenant/TenantBillsPage';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner fullScreen text="載入系統中..." />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getHomePathByRole(user.role)} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* 公開驗證頁面 */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            {/* 系統管理員工作台 (ADMIN) */}
            <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
              <Route element={<DashboardLayout />}>
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="/admin/users" element={<AdminUsersPage />} />
              </Route>
            </Route>

            {/* 房東工作台 (LANDLORD) */}
            <Route element={<ProtectedRoute allowedRoles={['LANDLORD']} />}>
              <Route element={<DashboardLayout />}>
                <Route path="/landlord" element={<LandlordDashboardPage />} />
                <Route path="/landlord/shared-meters" element={<LandlordSharedMetersPage />} />
                <Route path="/landlord/rooms" element={<LandlordRoomsPage />} />
                <Route path="/landlord/contracts" element={<LandlordContractsPage />} />
                <Route path="/landlord/meter-readings" element={<LandlordMeterReadingsPage />} />
                <Route path="/landlord/bills" element={<LandlordBillsPage />} />
              </Route>
            </Route>

            {/* 房客工作台 (TENANT) */}
            <Route element={<ProtectedRoute allowedRoles={['TENANT']} />}>
              <Route element={<DashboardLayout />}>
                <Route path="/tenant" element={<TenantDashboardPage />} />
                <Route path="/tenant/meter-readings" element={<TenantMeterReadingPage />} />
                <Route path="/tenant/bills" element={<TenantBillsPage />} />
              </Route>
            </Route>

            {/* 根路徑與未匹配路由導向 */}
            <Route path="/" element={<RootRedirect />} />
            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
