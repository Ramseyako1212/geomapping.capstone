'use client';

import { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { syncSessionCookies, clearSessionCookies } from '@/lib/session-cookies';
import { API_URL } from '@/lib/api-base';

interface User {
  // Users table fields (unified authentication)
  user_id: string;
  email: string;
  google_id?: string; // Required for customer/owner, NULL for admin
  role: 'customer' | 'owner' | 'admin'; // From Users.role enum
  is_active: boolean;

  // Profile-specific fields (from respective profile tables)
  full_name: string;
  contact_number?: string;
  avatar?: string; // Computed from full_name or profile_image_url

  // Role-specific metadata
  shopId?: string; // Shop ID (if owner with approved shop)
  businessId?: string; // Business ID (if owner)
  registrationStatus?: 'pending' | 'approved' | 'rejected' | 'suspended'; // Owner_Profile.registration_status
  profileImageUrl?: string; // Customer_Profile.profile_image_url
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  token: string | null;
  refreshToken: string | null;

  // Check if email exists
  checkEmailExists: (email: string) => Promise<boolean>;

  // Google OAuth login
  loginWithGoogle: (idToken: string) => Promise<void>;

  // Email registration (new)
  registerWithEmail: (email: string, password: string, name: string) => Promise<{ verification_token: string }>;

  // Email login (new)
  loginWithEmail: (email: string, password: string) => Promise<void>;

  // Email verification (new)
  verifyEmail: (token: string) => Promise<void>;

  // Resend verification email (new)
  resendVerificationEmail: (email: string) => Promise<void>;

  // Forgot password - request reset email (NEW)
  requestPasswordReset: (email: string) => Promise<void>;

  // Reset password with token (NEW)
  resetPassword: (token: string, newPassword: string, confirmPassword: string) => Promise<void>;

  // Select role after registration (new)
  selectRole: (role: 'customer' | 'owner') => Promise<void>;

  // Password login (for admin only)
  loginWithPassword: (email: string, passwordHash: string) => Promise<void>;

  // Refresh token (NEW)
  refreshAccessToken: () => Promise<void>;

  // Account management (NEW)
  updateProfile: (fullName?: string, contactNumber?: string, profilePicture?: string) => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string, confirmPassword: string) => Promise<void>;
  deactivateAccount: (password?: string) => Promise<void>;

  logout: () => void;

  // Check if user is authorized for a specific role
  hasRole: (role: 'customer' | 'owner' | 'admin') => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export class AuthApiError extends Error {
  needsVerification?: boolean;
  email?: string;

  constructor(message: string, options?: { needsVerification?: boolean; email?: string }) {
    super(message);
    this.name = 'AuthApiError';
    this.needsVerification = options?.needsVerification;
    this.email = options?.email;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Helper to decode JWT and get expiry time
  const getTokenExpiry = (token: string): number | null => {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.exp ? payload.exp * 1000 : null; // Convert to milliseconds
    } catch {
      return null;
    }
  };

  // Helper to check if token needs refresh (within 5 minutes of expiry)
  const isTokenExpiringSoon = (token: string): boolean => {
    const expiry = getTokenExpiry(token);
    if (!expiry) return false;
    const fiveMinutesMs = 5 * 60 * 1000;
    return expiry - Date.now() < fiveMinutesMs;
  };

  // Load tokens from localStorage on mount and refresh if needed
  useEffect(() => {
    const initializeAuth = async () => {
      const savedToken = localStorage.getItem('auth_token');
      const savedRefreshToken = localStorage.getItem('refresh_token');
      const savedUser = localStorage.getItem('user');

      if (savedToken) {
        setToken(savedToken);

        try {
          const profileRes = await fetch(`${API_URL}/auth/profile`, {
            headers: { Authorization: `Bearer ${savedToken}` },
          });
          if (!profileRes.ok) {
            localStorage.removeItem('auth_token');
            localStorage.removeItem('refresh_token');
            localStorage.removeItem('user');
            clearSessionCookies();
            setIsLoading(false);
            return;
          }
        } catch {
          /* network error — keep session for offline retry */
        }

        // Check if token is expiring soon and refresh if needed
        if (isTokenExpiringSoon(savedToken) && savedRefreshToken) {
          setRefreshToken(savedRefreshToken);
          try {
            console.log('Token expiring soon, attempting refresh...');
            const headers: HeadersInit = {
              'Content-Type': 'application/json',
            };

            const response = await fetch(`${API_URL}/auth/refresh-token`, {
              method: 'POST',
              headers,
              body: JSON.stringify({ refreshToken: savedRefreshToken }),
            });

            if (response.ok) {
              const data = await response.json();
              setToken(data.token);
              localStorage.setItem('auth_token', data.token);

              if (data.user) {
                const userData = createUserObject(data.user);
                setUser(userData);
                localStorage.setItem('user', JSON.stringify(userData));
              }
            } else {
              console.warn('Token refresh failed, clearing auth');
              localStorage.removeItem('auth_token');
              localStorage.removeItem('refresh_token');
              localStorage.removeItem('user');
            }
          } catch (error) {
            console.error('Token refresh error during init:', error);
            localStorage.removeItem('auth_token');
            localStorage.removeItem('refresh_token');
            localStorage.removeItem('user');
          }
        }
      }

      if (savedRefreshToken) {
        setRefreshToken(savedRefreshToken);
      }

      if (savedUser) {
        try {
          setUser(JSON.parse(savedUser));
        } catch (e) {
          console.error('Failed to parse saved user:', e);
          localStorage.removeItem('user');
        }
      }

      setIsLoading(false);
    };

    initializeAuth();
  }, []);

  useEffect(() => {
    if (token && user) {
      syncSessionCookies(token, user as unknown as Record<string, unknown>);
    } else if (!token) {
      clearSessionCookies();
    }
  }, [token, user]);

  // Helper to make API calls
  const apiCall = async (endpoint: string, method: string = 'POST', body?: any) => {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_URL}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'API request failed');
    }

    return response.json();
  };

  // Helper to create user object from API response
  const createUserObject = (apiUser: any): User => {
    const initials = apiUser.full_name
      ?.split(' ')
      .map((n: string) => n[0])
      .join('')
      .toUpperCase() || apiUser.email.split('@')[0].substring(0, 2).toUpperCase();

    return {
      user_id: apiUser.user_id,
      email: apiUser.email,
      google_id: apiUser.google_id,
      role: apiUser.role,
      is_active: apiUser.is_active ?? true,
      full_name: apiUser.full_name || '',
      contact_number: apiUser.contact_number,
      avatar: initials,
      shopId: apiUser.shopId,
      businessId: apiUser.businessId,
      registrationStatus: apiUser.registrationStatus,
      profileImageUrl: apiUser.profileImageUrl,
    };
  };

  const loginWithGoogle = async (idToken: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/google-login', 'POST', {
        id_token: idToken,
        role: 'owner',
      });

      setToken(response.token);
      if (response.refreshToken) {
        setRefreshToken(response.refreshToken);
        localStorage.setItem('refresh_token', response.refreshToken);
      }
      localStorage.setItem('auth_token', response.token);

      const userData = createUserObject(response.user);
      setUser(userData);
      localStorage.setItem('user', JSON.stringify(userData));

      return response;
    } catch (error) {
      console.error('Google login error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const registerWithEmail = async (email: string, password: string, name: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/email-register', 'POST', {
        email,
        password,
        full_name: name,
      });

      // Store temporary user and verification token
      const tempUser: User = {
        user_id: response.user_id,
        email,
        role: 'customer',
        is_active: true,
        full_name: name,
        avatar: name.split(' ').map((n: string) => n[0]).join('').toUpperCase(),
      };

      setUser(tempUser);
      localStorage.setItem('user', JSON.stringify(tempUser));

      return { verification_token: response.verification_code || response.verification_token };
    } catch (error) {
      console.error('Email registration error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/email-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, role: 'owner' }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 403 && data.needsVerification) {
          throw new AuthApiError(data.error || 'Please verify your email first', {
            needsVerification: true,
            email: data.email || email,
          });
        }
        throw new AuthApiError(data.error || 'API request failed');
      }

      setToken(data.token);
      if (data.refreshToken) {
        setRefreshToken(data.refreshToken);
        localStorage.setItem('refresh_token', data.refreshToken);
      }
      localStorage.setItem('auth_token', data.token);

      const userData = createUserObject(data.user);
      setUser(userData);
      localStorage.setItem('user', JSON.stringify(userData));
    } catch (error) {
      console.error('Email login error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const verifyEmail = async (verificationToken: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/verify-email', 'POST', {
        token: verificationToken,
      });

      // User can now proceed to role selection
      return response;
    } catch (error) {
      console.error('Email verification error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const resendVerificationEmail = async (email: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/resend-verification', 'POST', {
        email,
      });

      return response;
    } catch (error) {
      console.error('Resend verification error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const checkEmailExists = async (email: string): Promise<boolean> => {
    try {
      const response = await fetch(`${API_URL}/auth/check-email?email=${encodeURIComponent(email)}`);
      const data = await response.json();
      return data.exists || false;
    } catch (error) {
      console.error('Check email error:', error);
      throw error;
    }
  };

  const requestPasswordReset = async (email: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/forgot-password', 'POST', {
        email,
        app: 'owner',
        redirect_base: typeof window !== 'undefined' ? window.location.origin : undefined,
      });
      return response;
    } catch (error) {
      console.error('Password reset request error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const resetPassword = async (resetToken: string, newPassword: string, confirmPassword: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/reset-password', 'POST', {
        token: resetToken,
        newPassword,
        confirmPassword,
      });
      return response;
    } catch (error) {
      console.error('Password reset error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const refreshAccessToken = async () => {
    setIsLoading(true);
    try {
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      const response = await apiCall('/auth/refresh-token', 'POST', {
        refreshToken,
      });

      setToken(response.token);
      localStorage.setItem('auth_token', response.token);

      if (response.user) {
        const userData = createUserObject(response.user);
        setUser(userData);
        localStorage.setItem('user', JSON.stringify(userData));
      }

      return response;
    } catch (error) {
      console.error('Token refresh error:', error);
      // If refresh fails, logout
      logout();
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const selectRole = async (role: 'customer' | 'owner') => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/select-role', 'POST', { role });

      // Update user role
      if (user) {
        const updatedUser = { ...user, role };
        setUser(updatedUser);
        localStorage.setItem('user', JSON.stringify(updatedUser));
      }

      return response;
    } catch (error) {
      console.error('Select role error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithPassword = async (email: string, passwordHash: string) => {
    setIsLoading(true);
    try {
      // For admin only - this would call a different endpoint
      // For now, keeping the mock to maintain compatibility
      await new Promise(resolve => setTimeout(resolve, 1000));

      const userData: User = {
        user_id: `user_${Date.now()}`,
        email,
        role: 'admin',
        is_active: true,
        full_name: 'Admin User',
        contact_number: undefined,
        avatar: 'AU',
      };

      setUser(userData);
      localStorage.setItem('user', JSON.stringify(userData));
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (fullName?: string, contactNumber?: string, profilePicture?: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/profile', 'PUT', {
        full_name: fullName,
        contact_number: contactNumber,
        profile_picture: profilePicture,
      });

      // Update user in state
      if (user) {
        const updatedUser = {
          ...user,
          ...(fullName && { full_name: fullName }),
          ...(contactNumber && { contact_number: contactNumber }),
          ...(profilePicture && { profileImageUrl: profilePicture }),
        };
        setUser(updatedUser);
        localStorage.setItem('user', JSON.stringify(updatedUser));
      }

      return response;
    } catch (error) {
      console.error('Profile update error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const changePassword = async (oldPassword: string, newPassword: string, confirmPassword: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/change-password', 'PUT', {
        oldPassword,
        newPassword,
        confirmPassword,
      });

      // Log out user after password change (force re-login)
      logout();

      return response;
    } catch (error) {
      console.error('Change password error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const deactivateAccount = async (password?: string) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/deactivate-account', 'POST', {
        password,
      });

      // Clear auth data
      logout();

      return response;
    } catch (error) {
      console.error('Account deactivation error:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    clearSessionCookies();
    setUser(null);
    setToken(null);
    setRefreshToken(null);
    localStorage.removeItem('user');
    localStorage.removeItem('auth_token');
    localStorage.removeItem('refresh_token');
  };

  const hasRole = (role: 'customer' | 'owner' | 'admin'): boolean => {
    return user?.role === role;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user && user.is_active && !!token,
        isLoading,
        token,
        refreshToken,
        checkEmailExists,
        loginWithGoogle,
        registerWithEmail,
        loginWithEmail,
        verifyEmail,
        resendVerificationEmail,
        requestPasswordReset,
        resetPassword,
        selectRole,
        loginWithPassword,
        refreshAccessToken,
        updateProfile,
        changePassword,
        deactivateAccount,
        logout,
        hasRole,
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
