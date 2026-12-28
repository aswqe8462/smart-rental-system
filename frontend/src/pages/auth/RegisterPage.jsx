import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  User,
  Mail,
  Phone,
  Lock,
  Check,
  X,
  Loader2,
  Home,
  KeyRound,
  ArrowRight,
} from 'lucide-react';
import { useAuth, getHomePathByRole } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import {
  EMAIL_REGEX,
  PASSWORD_REGEX,
  PHONE_REGEX,
  getPasswordChecks,
} from '../../utils/validators';
import BrandLogo from '../../components/common/BrandLogo';

export default function RegisterPage() {
  const { user, loading: authLoading, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    role: 'TENANT',
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (!authLoading && user) {
    return <Navigate to={getHomePathByRole(user.role)} replace />;
  }

  const pwdChecks = getPasswordChecks(form.password);
  const passedRules = [pwdChecks.length, pwdChecks.upper, pwdChecks.lower, pwdChecks.digit].filter(
    Boolean
  ).length;

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const validate = () => {
    const errors = {};
    if (!form.full_name.trim()) {
      errors.full_name = '請輸入真實姓名';
    } else if (form.full_name.trim().length > 50) {
      errors.full_name = '姓名不可超過 50 字元';
    }

    if (!form.email.trim()) {
      errors.email = '請輸入電子信箱';
    } else if (!EMAIL_REGEX.test(form.email.trim())) {
      errors.email = '電子信箱格式不正確';
    }

    if (!form.phone.trim()) {
      errors.phone = '請輸入手機號碼';
    } else if (!PHONE_REGEX.test(form.phone.trim())) {
      errors.phone = '手機格式須為 09 開頭共 10 碼數字（例：0912345678）';
    }

    if (!PASSWORD_REGEX.test(form.password)) {
      errors.password = '密碼須為 8~32 碼，且包含大寫英文、小寫英文與數字';
    }

    if (form.confirmPassword !== form.password) {
      errors.confirmPassword = '兩次輸入的密碼不一致';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      const newUser = await register({
        email: form.email.trim().toLowerCase(),
        password: form.password,
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        role: form.role,
      });
      toast.success(`註冊成功！歡迎加入寓見・智慧租屋，${newUser.full_name}`);
      navigate(getHomePathByRole(newUser.role), { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err, '註冊失敗，請檢查輸入資料'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[960px] bg-surface rounded-[24px] border border-line shadow-panel overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* 左側極簡品牌欄 */}
        <section className="lg:col-span-4 relative overflow-hidden bg-gradient-to-b from-pine-700 via-pine-800 to-pine-900 text-white p-8 flex flex-col justify-between min-h-[180px]">
          <div
            className="pointer-events-none absolute -bottom-20 -right-16 w-56 h-56 rounded-full opacity-20 blur-3xl"
            style={{ background: '#C86D3B' }}
          />

          <div className="relative z-10">
            <BrandLogo variant="dark" />
          </div>

          <div className="relative z-10 my-6 lg:my-0 space-y-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold leading-snug">
              建立帳號，
              <br />
              輕鬆啟用。
            </h1>
            <p className="text-xs text-pine-200/85">支援房東與房客雙身分註冊</p>
          </div>

          <div className="relative z-10 hidden lg:block text-xs text-pine-300/75 pt-5 border-t border-white/10">
            台灣時區帳務計費基準
          </div>
        </section>

        {/* 右側居中表單 */}
        <section className="lg:col-span-8 p-7 sm:p-10 bg-surface">
          <div className="max-w-lg mx-auto space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">建立新帳號</h2>
              <p className="mt-1 text-sm text-ink-muted">請選擇身分並填寫基本聯絡資訊</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* 角色選擇 */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => updateField('role', 'TENANT')}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                    form.role === 'TENANT'
                      ? 'border-pine-700 bg-pine-50/70 ring-1 ring-pine-700'
                      : 'border-line hover:border-line-strong bg-surface'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      form.role === 'TENANT'
                        ? 'bg-pine-700 text-white'
                        : 'bg-surface-sub text-ink-muted'
                    }`}
                  >
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-ink">我是房客</p>
                    <p className="text-xs text-ink-muted">抄表與查帳繳費</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => updateField('role', 'LANDLORD')}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                    form.role === 'LANDLORD'
                      ? 'border-pine-700 bg-pine-50/70 ring-1 ring-pine-700'
                      : 'border-line hover:border-line-strong bg-surface'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      form.role === 'LANDLORD'
                        ? 'bg-pine-700 text-white'
                        : 'bg-surface-sub text-ink-muted'
                    }`}
                  >
                    <Home className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-ink">我是房東</p>
                    <p className="text-xs text-ink-muted">房源管理與核銷</p>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-semibold text-ink mb-1">
                    真實姓名 <span className="text-status-dangerText">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-name"
                      type="text"
                      maxLength={50}
                      value={form.full_name}
                      onChange={(e) => updateField('full_name', e.target.value)}
                      placeholder="王小明"
                      className={`arch-input pl-10 py-2 ${
                        fieldErrors.full_name ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                      }`}
                    />
                  </div>
                  {fieldErrors.full_name && (
                    <p className="mt-1 text-xs text-status-dangerText">{fieldErrors.full_name}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-semibold text-ink mb-1">
                    台灣手機號碼 <span className="text-status-dangerText">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-phone"
                      type="tel"
                      maxLength={10}
                      value={form.phone}
                      onChange={(e) => updateField('phone', e.target.value.replace(/\D/g, ''))}
                      placeholder="0912345678"
                      className={`arch-input pl-10 py-2 font-mono tabular-nums ${
                        fieldErrors.phone ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                      }`}
                    />
                  </div>
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs text-status-dangerText">{fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold text-ink mb-1">
                  電子信箱 <span className="text-status-dangerText">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="name@example.com"
                    className={`arch-input pl-10 py-2 ${
                      fieldErrors.email ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p className="mt-1 text-xs text-status-dangerText">{fieldErrors.email}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-ink mb-1">
                    設定密碼 <span className="text-status-dangerText">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-password"
                      type="password"
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => updateField('password', e.target.value)}
                      placeholder="8~32 碼含大小寫與數字"
                      className={`arch-input pl-10 py-2 ${
                        fieldErrors.password ? 'border-status-dangerText bg-status-dangerBg/30' : ''
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm-password"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    確認密碼 <span className="text-status-dangerText">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      value={form.confirmPassword}
                      onChange={(e) => updateField('confirmPassword', e.target.value)}
                      placeholder="再次輸入相同密碼"
                      className={`arch-input pl-10 py-2 ${
                        fieldErrors.confirmPassword
                          ? 'border-status-dangerText bg-status-dangerBg/30'
                          : ''
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* 精簡密碼規則檢核 */}
              <div className="space-y-1.5">
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4].map((lvl) => (
                    <div
                      key={lvl}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        passedRules >= lvl
                          ? passedRules === 4
                            ? 'bg-status-paidText'
                            : 'bg-ochre-500'
                          : 'bg-line'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {[
                    { ok: pwdChecks.length, label: '8~32 碼' },
                    { ok: pwdChecks.upper, label: '大寫英文' },
                    { ok: pwdChecks.lower, label: '小寫英文' },
                    { ok: pwdChecks.digit, label: '數字' },
                  ].map((rule) => (
                    <span
                      key={rule.label}
                      className={`inline-flex items-center gap-1 ${
                        rule.ok ? 'text-status-paidText font-semibold' : 'text-ink-subtle'
                      }`}
                    >
                      {rule.ok ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                      {rule.label}
                    </span>
                  ))}
                </div>
                {fieldErrors.password && (
                  <p className="text-xs text-status-dangerText">{fieldErrors.password}</p>
                )}
                {fieldErrors.confirmPassword && (
                  <p className="text-xs text-status-dangerText">{fieldErrors.confirmPassword}</p>
                )}
              </div>

              <button type="submit" disabled={submitting} className="w-full arch-btn-primary py-2.5">
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    建立帳號中...
                  </>
                ) : (
                  <>
                    完成註冊
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <p className="pt-3 border-t border-line text-center text-sm text-ink-muted">
              已經有帳號？{' '}
              <Link
                to="/login"
                className="font-bold text-pine-700 hover:text-terracotta-600 underline underline-offset-4 transition-colors"
              >
                返回登入頁
              </Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
