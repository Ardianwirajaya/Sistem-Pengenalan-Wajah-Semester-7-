import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  clearApiKey,
  getUser,
  loadStoredAuthConfig,
  login as apiLogin,
  logout as apiLogout,
  saveApiKey,
  setOnUnauthorized,
  type User,
} from '../api/client';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  loginWithToken: (rawToken: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const forceLogout = useCallback(() => {
    clearApiKey();
    setToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setOnUnauthorized(forceLogout);
    return () => setOnUnauthorized(null);
  }, [forceLogout]);

  useEffect(() => {
    let mounted = true;
    loadStoredAuthConfig()
      .then(({ apiKey }) => {
        if (!mounted) return;
        if (apiKey) {
          setToken(apiKey);
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    getUser()
      .then((me) => {
        if (!cancelled) {
          setUser(me);
        }
      })
      .catch(() => {
        if (!cancelled) {
          forceLogout();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, forceLogout]);

  const login = useCallback(
    async (identifier: string, password: string): Promise<User> => {
      const res = await apiLogin(identifier, password);
      queryClient.clear();
      setUser(res.user);
      setToken(res.token);
      return res.user;
    },
    [queryClient],
  );

  const loginWithToken = useCallback(
    async (rawToken: string): Promise<User> => {
      const clean = await saveApiKey(rawToken);
      try {
        const me = await getUser();
        queryClient.clear();
        setUser(me);
        setToken(clean);
        return me;
      } catch (err) {
        await clearApiKey();
        throw err;
      }
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch {
      // Ignore network/token errors during logout
    } finally {
      forceLogout();
    }
  }, [forceLogout]);

  return (
    <AuthContext.Provider value={{ user, token, loading, login, loginWithToken, logout, setUser }}>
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
