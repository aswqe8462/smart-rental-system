import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, Loader2, ArrowRight } from 'lucide-react';
import { useAuth, getHomePathByRole } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { EMAIL_REGEX } from '../../utils/validators';
import BrandLogo from '../../components/common/BrandLogo';

const DEMO_ACCOUNTS = [
  {
    key: 'LANDLORD',
    label: '房東',
    email: 'landlord.demo@smartrental.com',
    password: 'Demo123!',
  },
  {
    key: 'TENANT',
    label: '房客',
    email: 'tenant2.demo@smartrental.com',
    password: 'Demo123!',
  },
  {
    key: 'ADMIN',
    label: '管理員',
    email: 'admin@smartrental.com',
    password: 'Admin123!',
  },
];

export default function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState('');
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

  const handleSelectDemo = (account) => {
    setSelectedDemo(account.key);
    setEmail(account.email);
    setPassword(account.password);
    setFieldErrors({});
    toast.info(`已填入「${account.label}」示範帳號`);
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[920px] bg-surface rounded-[24px] border border-line shadow-panel overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* 左側：極簡留白建築品牌欄 */}
        <section className="lg:col-span-5 relative overflow-hidden bg-gradient-to-b from-pine-700 via-pine-800 to-pine-900 text-white p-8 sm:p-10 flex flex-col justify-between min-h-[220px] lg:min-h-[540px]">
          <div
            className="pointer-events-none absolute -bottom-20 -right-16 w-64 h-64 rounded-full opacity-20 blur-3xl"
            style={{ background: '#C86D3B' }}
          />

          <div className="relative z-10">
            <BrandLogo variant="dark" />
          </div>

          <div className="relative z-10 my-8 lg:my-0 space-y-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold leading-snug tracking-tight text-white">
              透明電表，
              <br />
              優雅收租。
            </h1>
            <p className="text-xs sm:text-sm text-pine-200/85 leading-relaxed">
              獨立抄表、公電分攤與線上核銷
            </p>
          </div>

          <div className="relative z-10 hidden lg:block text-xs text-pine-300/75 pt-5 border-t border-white/10">
            房東與房客共用月結平台
          </div>
        </section>

        {/* 右側：居中俐落登入表單 */}
        <section className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-center bg-surface">
          <div className="w-full max-w-sm mx-auto space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">帳號登入</h2>
              <p className="mt-1 text-sm text-ink-muted">請輸入您的電子信箱與密碼</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-email" className="block text-sm font-semibold text-ink mb-1.5">
                  電子信箱
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setSelectedDemo('');
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                    }}
                    placeholder="name@example.com"
                    className={`arch-input pl-10 ${
                      fieldErrors.email ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p className="mt-1 text-xs text-status-dangerText font-medium">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-ink mb-1.5"
                >
                  密碼
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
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
                    className={`arch-input pl-10 pr-10 ${
                      fieldErrors.password ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink transition-colors"
                    aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="mt-1 text-xs text-status-dangerText font-medium">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <button type="submit" disabled={submitting} className="w-full arch-btn-primary py-2.5 mt-2">
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    登入中...
                  </>
                ) : (
                  <>
                    登入系統
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* 輕量快速體驗切換列 */}
            <div className="pt-4 border-t border-line flex items-center justify-between gap-2 text-xs">
              <span className="text-ink-subtle shrink-0">快速帶入</span>
              <div className="flex items-center gap-1.5">
                {DEMO_ACCOUNTS.map((account) => {
                  const isActive = selectedDemo === account.key;
                  return (
                    <button
                      key={account.key}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSelectDemo(account)}
                      className={`px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-50 ${
                        isActive
                          ? 'bg-pine-50 border-pine-300 text-pine-800 font-bold'
                          : 'bg-surface-sub border-line text-ink-muted hover:text-ink hover:border-line-strong font-medium'
                      }`}
                    >
                      {account.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-center text-sm text-ink-muted">
              還沒有帳號？{' '}
              <Link
                to="/register"
                className="font-bold text-pine-700 hover:text-terracotta-600 underline underline-offset-4 transition-colors"
              >
                立即註冊
              </Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
