import axios from 'axios';
import { useAuthStore } from '../store';
import { safeStorage } from './storage';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://api.getarenova.com/api';

export const RAZORPAY_KEY_ID = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || 'rzp_live_ToWiCACQpuVBCX';

export const api = axios.create({
  baseURL: BASE_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  async (config) => {
    let token = useAuthStore.getState().token;
    
    if (!token) {
      try {
        const storedToken = await safeStorage.getItem('auth_token');
        if (storedToken && storedToken.trim().length > 0) {
          token = storedToken.trim();
          useAuthStore.setState({ token });
        }
      } catch (_) {
      }
    }

    if (token) {
      const cleanToken = token.trim();
      if (cleanToken.startsWith('Bearer ')) {
        config.headers.Authorization = cleanToken;
      } else {
        config.headers.Authorization = `Bearer ${cleanToken}`;
      }
    }

    if (config.data instanceof FormData) {
      if (typeof (config.headers as any)?.delete === 'function') {
        (config.headers as any).delete('Content-Type');
      }
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const url = (originalRequest?.url || '').toString();

    const isAuthRoute = url.includes('/auth/');
    const isPublicOrOptional = 
      url.includes('/banners') || 
      url.includes('/options') || 
      url.includes('/public') ||
      url.includes('/coaches/my/profile') ||
      url.includes('/coach-app/status');

    const hadAuthHeader = !!originalRequest?.headers?.Authorization;

    if (
      status === 401 && 
      !originalRequest?._retry && 
      !isAuthRoute && 
      !isPublicOrOptional && 
      hadAuthHeader
    ) {
      if (originalRequest) originalRequest._retry = true;

      const refreshToken = useAuthStore.getState().refreshToken;
      if (refreshToken) {
        try {
          const refreshRes = await axios.post(`${BASE_URL}/auth/refresh-token`, {
            refreshToken
          });
          const newToken = 
            refreshRes.data?.token || 
            refreshRes.data?.accessToken || 
            refreshRes.data?.access_token || 
            refreshRes.data?.data?.token || 
            refreshRes.data?.data?.accessToken;

          if (newToken) {
            // Replace only the access token with the returned token. Keep the original refresh token.
            useAuthStore.getState().setToken(newToken);
            const cleanToken = newToken.trim().startsWith('Bearer ') ? newToken.trim() : `Bearer ${newToken.trim()}`;
            originalRequest.headers.Authorization = cleanToken;
            return api(originalRequest);
          }
        } catch (refreshErr: any) {
          console.warn('[API Interceptor] Token refresh failed:', refreshErr?.response?.status || refreshErr.message);
        }
      }

      const currentToken = useAuthStore.getState().token;
      if (currentToken) {
        console.warn(`[API Interceptor] 401 Unauthorized on protected endpoint: ${url}. Logging out session.`);
        setTimeout(() => {
          useAuthStore.getState().logout();
        }, 100);
      }
    }
    
    return Promise.reject(error);
  }
);
