import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/store/authStore';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';

/**
 * Resolve an API path the backend returns (e.g. "/api/rates/referral/wise")
 * against the API's own origin, not the frontend's.
 */
export function apiUrl(path: string): string {
  return new URL(path, BASE_URL).toString();
}

export const apiClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ── Request interceptor: attach Bearer token ───────────────────────────
apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Token refresh ──────────────────────────────────────────────────────
// Access tokens last 15 minutes. On a 401 we get a new one with the
// httpOnly refresh cookie and replay the request once. Concurrent 401s
// share a single refresh call.
const NO_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/firebase-login', '/auth/refresh', '/auth/logout'];

let refreshPromise: Promise<string> | null = null;

function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<{ accessToken: string }>(`${BASE_URL}/auth/refresh`, {}, { withCredentials: true })
      .then((r) => {
        const { accessToken } = r.data;
        const { user, login } = useAuthStore.getState();
        if (user) login(user, accessToken);
        return accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetriableConfig | undefined;
    const isAuthCall = NO_REFRESH_PATHS.some((p) => original?.url?.includes(p));

    if (
      error.response?.status === 401 &&
      original &&
      !original._retried &&
      !isAuthCall &&
      useAuthStore.getState().isAuthenticated
    ) {
      original._retried = true;
      try {
        const token = await refreshAccessToken();
        original.headers.Authorization = `Bearer ${token}`;
        return apiClient(original);
      } catch {
        // Refresh token missing or expired: fall through to logout.
      }
    }

    if (error.response?.status === 401 && !isAuthCall) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  },
);

export default apiClient;
