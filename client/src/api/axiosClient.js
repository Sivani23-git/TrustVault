import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete']);

// Kept strictly in memory (never in localStorage or sessionStorage)
let inMemoryCsrfToken = null;
let pendingCsrfRequest = null;

export function setCsrfToken(token) {
  inMemoryCsrfToken = typeof token === 'string' && token.length > 0 ? token : null;
}

export function clearCsrfToken() {
  inMemoryCsrfToken = null;
}

async function fetchCsrfToken() {
  if (!pendingCsrfRequest) {
    pendingCsrfRequest = axios
      .get(`${API_BASE_URL}/auth/csrf-token`, { withCredentials: true })
      .then((res) => {
        const token = res.data?.csrfToken || null;
        setCsrfToken(token);
        return token;
      })
      .finally(() => {
        pendingCsrfRequest = null;
      });
  }
  return pendingCsrfRequest;
}

/**
 * Shared Axios instance configured for session-based API communication.
 * `withCredentials: true` ensures HttpOnly session cookies are sent on requests,
 * and mutating requests attach the session-bound X-CSRF-Token header.
 */
const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

axiosClient.interceptors.request.use(async (config) => {
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    if (config.headers && typeof config.headers.delete === 'function') {
      config.headers.delete('Content-Type');
    } else if (config.headers) {
      delete config.headers['Content-Type'];
    }
  }

  const method = String(config.method || 'get').toLowerCase();
  if (MUTATING_METHODS.has(method)) {
    const token = inMemoryCsrfToken || (await fetchCsrfToken());
    if (token) {
      if (config.headers && typeof config.headers.set === 'function') {
        config.headers.set('X-CSRF-Token', token);
      } else if (config.headers) {
        config.headers['X-CSRF-Token'] = token;
      }
    }
  }

  return config;
});

axiosClient.interceptors.response.use(
  (response) => {
    if (response.data && typeof response.data === 'object' && response.data.csrfToken) {
      setCsrfToken(response.data.csrfToken);
    }
    return response;
  },
  async (error) => {
    const originalConfig = error.config;
    let payload = error.response?.data;

    if (
      typeof Blob !== 'undefined' &&
      payload instanceof Blob &&
      payload.type?.includes('application/json')
    ) {
      try {
        const text = await payload.text();
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    // If a session rotated or expired CSRF token, refresh once and retry
    if (
      error.response?.status === 403 &&
      payload?.code === 'CSRF_TOKEN_INVALID' &&
      originalConfig &&
      !originalConfig._csrfRetried
    ) {
      originalConfig._csrfRetried = true;
      clearCsrfToken();
      await fetchCsrfToken();
      return axiosClient(originalConfig);
    }

    const message =
      payload?.message ||
      error.message ||
      'An unexpected network error occurred.';
    const normalizedError = new Error(message);
    normalizedError.status = error.response?.status;
    normalizedError.code = payload?.code;
    return Promise.reject(normalizedError);
  }
);

export default axiosClient;
