import axios from 'axios';

export const TOKEN_KEY = 'nijatask_token';
/** Submission note drafts: nijatask_draft_<userId>_<taskId> */
export const DRAFT_PREFIX = 'nijatask_draft_';
/** When the session ends (401) the app listens for this event and signs the user out */
export const UNAUTHORIZED_EVENT = 'nijatask:unauthorized';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => {
    // The server renews an ageing token (server/src/middleware/auth.ts)
    const renewed = res.headers['x-renewed-token'];
    if (typeof renewed === 'string' && localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, renewed);
    return res;
  },
  (error) => {
    const isAuthCall = /\/auth\/(login|register)$/.test(error?.config?.url ?? '');
    if (error?.response?.status === 401 && !isAuthCall) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(error);
  }
);

/** Extracts the error message returned by the server so it can be shown to the user */
export const getErrorMessage = (err: unknown, fallback = 'Something went wrong'): string => {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'Could not reach the server. Check your internet connection.';
    const msg = (err.response.data as { message?: unknown } | undefined)?.message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
};

export default api;
