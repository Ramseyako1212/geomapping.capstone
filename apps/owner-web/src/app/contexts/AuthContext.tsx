import { createContext, useContext, useState, ReactNode, useEffect } from 'react';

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

  // Google OAuth login
  loginWithGoogle: (email: string, googleId: string, profile: { name: string; picture?: string }) => Promise<void>;

  // Email registration (new)
  registerWithEmail: (email: string, password: string, name: string) => Promise<{ verification_token: string }>;

  // Email login (new)
  loginWithEmail: (email: string, password: string) => Promise<void>;

  // Email verification (new)
  verifyEmail: (token: string) => Promise<void>;

  // Resend verification email (new)
  resendVerificationEmail: (email: string) => Promise<void>;

  // Select role after registration (new)
  selectRole: (role: 'customer' | 'owner') => Promise<void>;

  // Password login (for admin only)
  loginWithPassword: (email: string, passwordHash: string) => Promise<void>;

  logout: () => void;

  // Check if user is authorized for a specific role
  hasRole: (role: 'customer' | 'owner' | 'admin') => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load token from localStorage on mount
  useEffect(() => {
    const savedToken = localStorage.getItem('auth_token');
    const savedUser = localStorage.getItem('user');

    if (savedToken) {
      setToken(savedToken);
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
  }, []);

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
      is_active: apiUser.is_active,
      full_name: apiUser.full_name || '',
      contact_number: apiUser.contact_number,
      avatar: initials,
      shopId: apiUser.shopId,
      businessId: apiUser.businessId,
      registrationStatus: apiUser.registrationStatus,
      profileImageUrl: apiUser.profileImageUrl,
    };
  };

  const loginWithGoogle = async (email: string, googleId: string, profile: { name: string; picture?: string }) => {
    setIsLoading(true);
    try {
      const response = await apiCall('/auth/google-login', 'POST', {
        email,
        google_id: googleId,
        full_name: profile.name,
      });

      setToken(response.token);
      localStorage.setItem('auth_token', response.token);

      // If new user, store temporary user info and redirect to role selection
      if (response.user.isNewUser) {
        const tempUser: User = {
          user_id: response.user.user_id,
          email: response.user.email,
          role: response.user.role || 'customer',
          is_active: true,
          full_name: profile.name,
          avatar: profile.picture || profile.name.split(' ').map((n: string) => n[0]).join('').toUpperCase(),
          google_id: googleId,
        };
        setUser(tempUser);
        localStorage.setItem('user', JSON.stringify(tempUser));
      } else {
        const userData = createUserObject(response.user);
        setUser(userData);
        localStorage.setItem('user', JSON.stringify(userData));
      }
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

      return { verification_token: response.verification_token };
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
      const response = await apiCall('/auth/email-login', 'POST', {
        email,
        password,
      });

      setToken(response.token);
      localStorage.setItem('auth_token', response.token);

      const userData = createUserObject(response.user);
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

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('user');
    localStorage.removeItem('auth_token');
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
        loginWithGoogle,
        registerWithEmail,
        loginWithEmail,
        verifyEmail,
        resendVerificationEmail,
        selectRole,
        loginWithPassword,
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
