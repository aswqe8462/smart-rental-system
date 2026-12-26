import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Building2, Mail, Lock, Eye, EyeOff, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth, getHomePathByRole } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { EMAIL_REGEX } from '../../utils/validators';

const DEMO_ACCOUNTS = [
  {
    label: '管理員',
    email: 'admin@smartrental.com',
    password: 'Admin123!',
  },
  {
    label: '示範房東',
    email: 'landlord.demo@smartrental.com',
    password: 'Demo123!',
  },
  {
    label: '示範房客',
    email: 'tenant1.demo@smartrental.com',
    password: 'Demo123!',
  },
];

export default function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  if (!authLoading && user) {
    return <Navigate to={getHomePathByRole(user.role)} replace />;
  }

  const validate = () => {
    const errors = {};
    if (!email.trim()) {
      errors.email = '請輸入電子信箱';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = '電子信箱格式不正確';
    }
    if (!password) {
      errors.password = '請輸入密碼';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      const loggedInUser = await login(email.trim().toLowerCase(), password);
      toast.success(`歡迎回來，${loggedInUser.full_name}！`);
      navigate(getHomePathByRole(loggedInUser.role), { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err, '登入失敗，請檢查帳號與密碼'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-md shadow-indigo-200">
          <Building2 className="w-6 h-6" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-slate-900 tracking-tight">
          智慧租屋管理系統
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          獨立電表抄表、公電分攤與帳單線上核銷平台
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-8 rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900 mb-6">帳號登入</h2>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                電子信箱
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                  }}
                  placeholder="name@example.com"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    fieldErrors.email ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                密碼
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                  }}
                  placeholder="請輸入密碼"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    fieldErrors.password ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.password}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? '登入驗證中...' : '登入系統'}
            </button>
          </form>

          {/* 評測用 Demo 帳號快速填入（低調輔助區塊） */}
          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                評測用 Demo 帳號快速填入
              </span>
              <span className="text-[11px] text-slate-400">一鍵帶入帳密</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setEmail(account.email);
                    setPassword(account.password);
                    setFieldErrors({});
                    toast.info(`已填入${account.label}示範帳號，請點擊登入系統`);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-xs font-medium text-slate-600 transition-colors disabled:opacity-50"
                >
                  {account.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 text-center text-sm text-slate-600">
            還沒有帳號？{' '}
            <Link
              to="/register"
              className="font-semibold text-indigo-600 hover:text-indigo-700"
            >
              立即註冊房東 / 房客帳號
            </Link>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>採用 JWT 2 小時安全驗證與三角色 RBAC 權限控管</span>
        </div>
      </div>
    </div>
  );
}
