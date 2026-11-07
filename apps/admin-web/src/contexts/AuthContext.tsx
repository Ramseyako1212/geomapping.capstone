'use client';

import { createContext, useContext, useState, ReactNode, useEffect, useRef } from 'react';
import { apiFetch, readApiJson } from '@/lib/api';

interface User {
  user_id: string;
  email: string;
  role: 'admin';
  full_name: string;
  avatar: string;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{
    message?: string;
    dev_reset_link?: string;
    warning?: string;
  }>;
  resetPassword: (
    token: string,
    newPassword: string,
    confirmPassword: string,
  ) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function readStoredAuth(): { token: string | null; user: User | null } {
  if (typeof window === 'undefined') return { token: null, user: null };
  try {
    const token = localStorage.getItem('admin_token');
    const raw = localStorage.getItem('admin_user');
    if (!token || !raw) return { token: null, user: null };
    const user = JSON.parse(raw) as User;
    if (user?.role !== 'admin' || !user.user_id) return { token: null, user: null };
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

function clearStoredAuth() {
  localStorage.removeItem('admin_token');
  localStorage.removeItem('admin_user');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const sessionEpochRef = useRef(0);

  useEffect(() => {
    const epoch = sessionEpochRef.current;
    const validateSession = async () => {
      // Hydrate immediately so post-login navigation is not bounced to /
      const stored = readStoredAuth();
      if (stored.token && stored.user) {
        setToken(stored.token);
        setUser(stored.user);
      } else {
        setIsLoading(false);
        return;
      }

      try {
        const res = await apiFetch('/auth/me', {
          headers: { Authorization: `Bearer ${stored.token}` },
          signal: AbortSignal.timeout(10000),
        });
        // A newer login() must not be wiped by a stale /auth/me response.
        if (epoch !== sessionEpochRef.current) return;
        if (!res.ok) {
          clearStoredAuth();
          setToken(null);
          setUser(null);
          return;
        }
        const data = await readApiJson(res);
        if (epoch !== sessionEpochRef.current) return;
        if (data.user?.role !== 'admin') {
          clearStoredAuth();
          setToken(null);
          setUser(null);
          return;
        }
        const profileName =
          typeof data.profile?.full_name === 'string' && data.profile.full_name.trim()
            ? data.profile.full_name.trim()
            : null;
        const userData: User = {
          user_id: data.user.user_id,
          email: data.user.email,
          role: 'admin',
          full_name: profileName || stored.user.full_name || 'Admin',
          avatar: (profileName || data.user.email || 'A')[0].toUpperCase(),
        };
        setToken(stored.token);
        setUser(userData);
        localStorage.setItem('admin_user', JSON.stringify(userData));
      } catch {
        // Keep stored session on transient network blips; only clear on hard auth failure above.
      } finally {
        if (epoch === sessionEpochRef.current) setIsLoading(false);
      }
    };
    void validateSession();
  }, []);

  const login = async (email: string, password: string) => {
    sessionEpochRef.current += 1;
    const response = await apiFetch('/auth/email-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
        role: 'admin',
      }),
      signal: AbortSignal.timeout(45000),
    });

    const data = await readApiJson(response);

    if (!response.ok) {
      throw new Error(data.error || data.message || 'Login failed');
    }

    if (!data.token || data.user?.role !== 'admin') {
      throw new Error('Access denied. Admin only.');
    }

    const userData: User = {
      user_id: data.user.user_id,
      email: data.user.email,
      role: 'admin',
      full_name: 'Admin',
      avatar: (data.user.email || 'A')[0].toUpperCase(),
    };

    // Persist first so dashboard layout cannot race and bounce to login
    localStorage.setItem('admin_token', data.token);
    localStorage.setItem('admin_user', JSON.stringify(userData));
    setToken(data.token);
    setUser(userData);
    setIsLoading(false);
  };

  const requestPasswordReset = async (email: string) => {
    const response = await apiFetch('/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        app: 'admin',
        redirect_base: typeof window !== 'undefined' ? window.location.origin : undefined,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await readApiJson(response);
    if (!response.ok) {
      throw new Error(data.error || data.message || 'Password reset request failed');
    }
    return data as {
      message?: string;
      dev_reset_link?: string;
      warning?: string;
    };
  };

  const resetPassword = async (
    token: string,
    newPassword: string,
    confirmPassword: string,
  ) => {
    const response = await apiFetch('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword, confirmPassword }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await readApiJson(response);
    if (!response.ok) {
      throw new Error(data.error || data.message || 'Password reset failed');
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    clearStoredAuth();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user && !!token,
        isLoading,
        token,
        login,
        requestPasswordReset,
        resetPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
