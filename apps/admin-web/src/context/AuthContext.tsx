import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  api,
  clearStoredAuth,
  getStoredToken,
  getStoredUser,
  onUnauthorized,
  setStoredAuth,
} from '../lib/api';
import type { AuthUser } from '../types/api';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const forceLogout = useCallback(() => {
    clearStoredAuth();
    setToken(null);
    setUser(null);
    queryClient.clear(); // drop every cached query from the previous user
  }, [queryClient]);

  useEffect(() => {
    onUnauthorized(forceLogout);
  }, [forceLogout]);

  // Re-validate whenever the token changes (not only on mount).
  // `cancelled` prevents an old in-flight /me from overwriting a newer login.
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    api
      .me()
      .then((me) => {
        if (!cancelled) {
          setUser(me);
          setStoredAuth(token, me);
        }
      })
      .catch(() => {
        // 401 goes through onUnauthorized -> forceLogout
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const res = await api.login(identifier, password);
      queryClient.clear(); // belt-and-suspenders: never let old user's data survive a switch
      setStoredAuth(res.token, res.user);
      setToken(res.token);
      setUser(res.user);
      return res.user;
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await api.logout();
      }
    } catch {
      // Ignore network/token errors during logout
    } finally {
      forceLogout();
    }
  }, [forceLogout]);

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }
  return ctx;
}