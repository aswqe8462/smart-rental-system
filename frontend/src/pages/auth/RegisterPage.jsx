import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Building2,
  User,
  Mail,
  Phone,
  Lock,
  Check,
  X,
  Loader2,
  Home,
  KeyRound,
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
      toast.success(`註冊成功！歡迎加入智慧租屋管理系統，${newUser.full_name}`);
      navigate(getHomePathByRole(newUser.role), { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err, '註冊失敗，請檢查輸入資料'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg text-center">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-md shadow-indigo-200">
          <Building2 className="w-6 h-6" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-slate-900 tracking-tight">
          建立新帳號
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          選擇您的身分（房客或房東），開始使用智慧租屋管理系統
        </p>
      </div>

      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="bg-white py-8 px-6 sm:px-8 rounded-2xl border border-slate-200 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* 角色選擇 (僅限 TENANT / LANDLORD) */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                註冊身分 <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => updateField('role', 'TENANT')}
                  className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all ${
                    form.role === 'TENANT'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                      form.role === 'TENANT'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">我是房客</p>
                    <p className="text-xs text-slate-500">抄表與查帳繳費</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => updateField('role', 'LANDLORD')}
                  className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all ${
                    form.role === 'LANDLORD'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                      form.role === 'LANDLORD'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Home className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">我是房東</p>
                    <p className="text-xs text-slate-500">管理物件與出帳核銷</p>
                  </div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  真實姓名 <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-name"
                    type="text"
                    maxLength={50}
                    value={form.full_name}
                    onChange={(e) => updateField('full_name', e.target.value)}
                    placeholder="王小明"
                    className={`w-full pl-10 pr-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.full_name ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                    }`}
                  />
                </div>
                {fieldErrors.full_name && (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.full_name}</p>
                )}
              </div>

              <div>
                <label htmlFor="reg-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                  台灣手機號碼 <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-phone"
                    type="tel"
                    maxLength={10}
                    value={form.phone}
                    onChange={(e) => updateField('phone', e.target.value.replace(/\D/g, ''))}
                    placeholder="0912345678"
                    className={`w-full pl-10 pr-3 py-2.5 rounded-xl border text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      fieldErrors.phone ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                    }`}
                  />
                </div>
                {fieldErrors.phone && (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.phone}</p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                電子信箱 <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="name@example.com"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    fieldErrors.email ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                設定密碼 <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => updateField('password', e.target.value)}
                  placeholder="8~32 碼含大小寫英文與數字"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    fieldErrors.password ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
              </div>
              {/* 即時密碼規則檢核 */}
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
                {[
                  { ok: pwdChecks.length, label: '長度 8~32 字元' },
                  { ok: pwdChecks.upper, label: '含大寫英文字母' },
                  { ok: pwdChecks.lower, label: '含小寫英文字母' },
                  { ok: pwdChecks.digit, label: '含數字 (0-9)' },
                ].map((rule) => (
                  <div
                    key={rule.label}
                    className={`flex items-center gap-1.5 ${
                      rule.ok ? 'text-emerald-600 font-medium' : 'text-slate-400'
                    }`}
                  >
                    {rule.ok ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                    <span>{rule.label}</span>
                  </div>
                ))}
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-confirm-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                確認密碼 <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={(e) => updateField('confirmPassword', e.target.value)}
                  placeholder="請再次輸入相同密碼"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    fieldErrors.confirmPassword ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
              </div>
              {fieldErrors.confirmPassword && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.confirmPassword}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? '建立帳號中...' : '完成註冊'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-center text-sm text-slate-600">
            已經有帳號？{' '}
            <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">
              返回登入頁
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
