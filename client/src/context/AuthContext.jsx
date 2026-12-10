import { useCallback, useEffect, useMemo, useState } from 'react';
import axiosClient, { clearCsrfToken } from '../api/axiosClient';
import { AuthContext } from './authContextInstance';

/**
 * Provides application-wide authentication state backed strictly by
 * HTTP-only server-side session cookies (never localStorage/sessionStorage).
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await axiosClient.get('/auth/me');
      setUser(data.user || null);
      return data.user || null;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    axiosClient
      .get('/auth/me')
      .then(({ data }) => {
        if (active) {
          setUser(data.user || null);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const register = useCallback(async ({ name, email, password }) => {
    const { data } = await axiosClient.post('/auth/register', {
      name,
      email,
      password,
    });
    return data;
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const { data } = await axiosClient.post('/auth/login', {
      email,
      password,
    });
    setUser(data.user || null);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await axiosClient.post('/auth/logout');
    } finally {
      clearCsrfToken();
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      loading,
      register,
      login,
      logout,
      refreshUser,
    }),
    [user, loading, register, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
