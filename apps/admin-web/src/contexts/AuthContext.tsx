'use client';

import { createContext, useContext, useState, ReactNode, useEffect } from 'react';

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
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// For local development, using localhost
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const validateSession = async () => {
      const savedToken = localStorage.getItem('admin_token');
      const savedUser = localStorage.getItem('admin_user');

      if (!savedToken || !savedUser) {
        setIsLoading(false);
        return;
      }

      try {
        const res = await fetch(`${API_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (!res.ok) {
          localStorage.removeItem('admin_token');
          localStorage.removeItem('admin_user');
          setIsLoading(false);
          return;
        }
        const data = await res.json();
        if (data.user?.role !== 'admin') {
          localStorage.removeItem('admin_token');
          localStorage.removeItem('admin_user');
          setIsLoading(false);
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
          full_name: profileName || JSON.parse(savedUser).full_name || 'Admin',
          avatar: (profileName || data.user.email || 'A')[0].toUpperCase(),
        };
        setToken(savedToken);
        setUser(userData);
        localStorage.setItem('admin_user', JSON.stringify(userData));
      } catch {
        setToken(savedToken);
        setUser(JSON.parse(savedUser));
      }
      setIsLoading(false);
    };
    void validateSession();
  }, []);

  const login = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/email-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Login failed');
      }

      if (data.user.role !== 'admin') {
        throw new Error('Access denied. Admin only.');
      }

      const userData: User = {
        user_id: data.user.user_id,
        email: data.user.email,
        role: 'admin',
        full_name: 'Admin',
        avatar: 'A',
      };

      setToken(data.token);
      setUser(userData);
      localStorage.setItem('admin_token', data.token);
      localStorage.setItem('admin_user', JSON.stringify(userData));
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user && !!token,
        isLoading,
        token,
        login,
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
