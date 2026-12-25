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

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner fullScreen text="載入系統中..." />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getHomePathByRole(user.role)} replace />;
}

function ComingSoonPlaceholder({ title }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-500 mt-2">此功能頁面將於下一個開發子步驟建置完成。</p>
    </div>
  );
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

            {/* 房客工作台 (TENANT - 3C 實作) */}
            <Route element={<ProtectedRoute allowedRoles={['TENANT']} />}>
              <Route element={<DashboardLayout />}>
                <Route path="/tenant" element={<ComingSoonPlaceholder title="房客租屋總覽" />} />
                <Route path="/tenant/*" element={<ComingSoonPlaceholder title="房客服務模組" />} />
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
