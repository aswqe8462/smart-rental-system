import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'smart_rental_token';
export const ACCOUNT_DISABLED_CODE = 'ACCOUNT_DISABLED';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000/api/v1';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

// 註冊全域 401 未授權回呼（由 AuthContext / ToastContext 綁定）
let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

// Request 攔截器：自動夾帶 Authorization Bearer JWT
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response 攔截器：非登入端點收到 401 或停權專用 403 (ACCOUNT_DISABLED) 自動登出並導回登入頁
// 注意：一般角色／擁有權越權之 403（不含 ACCOUNT_DISABLED）絕不觸發登出
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const errorCode = error.response?.data?.code;
    const requestUrl = error.config?.url || '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    const isAccountDisabled = status === 403 && errorCode === ACCOUNT_DISABLED_CODE;

    if ((status === 401 || isAccountDisabled) && !isAuthEndpoint) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (typeof unauthorizedHandler === 'function') {
        unauthorizedHandler(
          error.response?.data?.message ||
            (isAccountDisabled
              ? '帳號已被停用，請聯繫系統管理員'
              : '登入已逾時，請重新登入')
        );
      }
    }

    return Promise.reject(error);
  }
);

/**
 * 統一萃取後端錯誤訊息
 */
export function getErrorMessage(error, fallback = '操作失敗，請稍後再試') {
  if (!error) return fallback;
  if (error.response?.data?.message) return error.response.data.message;
  if (error.code === 'ECONNABORTED') return '連線逾時，請檢查網路狀態或稍後再試';
  if (error.message === 'Network Error') return '目前無法連線至系統，請檢查網路狀態或稍後再試';
  return error.message || fallback;
}

export default apiClient;
