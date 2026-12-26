import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient, {
  TOKEN_STORAGE_KEY,
  setUnauthorizedHandler,
} from '../api/client';
import { useToast } from './ToastContext';

const AuthContext = createContext(null);

export function getHomePathByRole(role) {
  switch (role) {
    case 'ADMIN':
      return '/admin';
    case 'LANDLORD':
      return '/landlord';
    case 'TENANT':
      return '/tenant';
    default:
      return '/login';
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const toast = useToast();
  const handlingAuthErrorRef = useRef(false);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
  }, []);

  // 綁定全域 401 與停權 403 (ACCOUNT_DISABLED) 攔截處理：清除 Token、顯示提示並導回登入頁
  useEffect(() => {
    setUnauthorizedHandler((message) => {
      if (handlingAuthErrorRef.current) return;
      handlingAuthErrorRef.current = true;
      clearSession();
      toast.error(message || '登入效期已過期，請重新登入');
      navigate('/login', { replace: true });
      setTimeout(() => {
        handlingAuthErrorRef.current = false;
      }, 1500);
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession, navigate, toast]);

  // 頁面重整時透過 /api/v1/auth/me 還原登入狀態
  const refreshMe = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }

    try {
      const res = await apiClient.get('/auth/me');
      const me = res.data?.data || null;
      if (me && me.is_active === false) {
        clearSession();
        toast.error('帳號已被停用，請聯繫系統管理員');
        navigate('/login', { replace: true });
        return null;
      }
      setUser(me);
      return me;
    } catch {
      clearSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearSession, navigate, toast]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (email, password) => {
    const res = await apiClient.post('/auth/login', { email, password });
    const { token, user: loggedInUser } = res.data.data;
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await apiClient.post('/auth/register', payload);
    const { token, user: newUser } = res.data.data;
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    setUser(newUser);
    return newUser;
  }, []);

  const logout = useCallback(
    (showMessage = true) => {
      clearSession();
      if (showMessage) {
        toast.info('您已安全登出系統');
      }
      navigate('/login', { replace: true });
    },
    [clearSession, navigate, toast]
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refreshMe,
    }),
    [user, loading, login, register, logout, refreshMe]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth 必須在 AuthProvider 內部使用');
  }
  return ctx;
}
