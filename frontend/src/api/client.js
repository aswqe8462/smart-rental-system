import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'smart_rental_token';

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

// Response 攔截器：非登入端點收到 401 自動登出、顯示 Toast 並導回登入頁
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthEndpoint) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (typeof unauthorizedHandler === 'function') {
        unauthorizedHandler(
          error.response?.data?.message || '登入效期已過期，請重新登入'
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
  if (error.code === 'ECONNABORTED') return '請求逾時，請確認網路與伺服器狀態';
  if (error.message === 'Network Error') return '無法連線至後端伺服器，請確認服務是否啟動';
  return error.message || fallback;
}

export default apiClient;
