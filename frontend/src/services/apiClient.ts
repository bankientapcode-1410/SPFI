import axios from 'axios';

const TOKEN_KEY = 'smartpc_token';
const REFRESH_KEY = 'smartpc_refresh_token';
const USER_KEY = 'smartpc_user';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY) || sessionStorage.getItem(REFRESH_KEY);
}

export function clearStoredAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(USER_KEY);
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 0, // Không giới hạn timeout (0 = infinite / no timeout)
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const url: string = originalRequest?.url || '';

    const isAuthEndpoint =
      url.includes('/api/v1/auth/login') ||
      url.includes('/api/v1/auth/register') ||
      url.includes('/api/v1/auth/refresh') ||
      url.includes('/api/v1/auth/social');

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      const refreshToken = getStoredRefreshToken();
      if (refreshToken && !refreshToken.startsWith('mock-refresh-')) {
        originalRequest._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${import.meta.env.VITE_API_BASE_URL || ''}/api/v1/auth/refresh`, {
                refresh_token: refreshToken,
              })
              .then((res) => {
                const payload = res.data?.data;
                if (payload?.access_token) {
                  const targetStorage = localStorage.getItem(REFRESH_KEY) ? localStorage : sessionStorage;
                  targetStorage.setItem(TOKEN_KEY, payload.access_token);
                  if (payload.refresh_token) {
                    targetStorage.setItem(REFRESH_KEY, payload.refresh_token);
                  }
                  if (payload.user) {
                    targetStorage.setItem(USER_KEY, JSON.stringify(payload.user));
                  }
                  return payload.access_token as string;
                }
                return null;
              })
              .catch(() => {
                clearStoredAuth();
                return null;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }

          const newToken = await refreshPromise;
          if (newToken) {
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            return apiClient(originalRequest);
          }
        } catch {
          clearStoredAuth();
        }
      }
    }

    console.warn('[API Client Error]:', error?.response?.data || error?.message);
    return Promise.reject(error);
  }
);

/** Quá thời gian chờ: backend vẫn có thể đang chạy, nên không tính là mất kết nối. */
export function isRequestTimeout(error: unknown): boolean {
  return axios.isAxiosError(error) && error.code === 'ECONNABORTED';
}

export default apiClient;
