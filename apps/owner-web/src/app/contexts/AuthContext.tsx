import { createContext, useContext, useState, ReactNode, useEffect } from 'react';

interface User {
  id: string;
  email: string;
  name: string;
  avatar: string;
  role: 'owner' | 'customer';
  shopId?: string;
  registrationStatus?: 'pending' | 'approved' | 'rejected';
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, provider: 'google') => Promise<void>;
  logout: () => void;
  register: (email: string, name: string, role: 'owner' | 'customer') => Promise<void>;
  updateRegistrationStatus: (status: 'pending' | 'approved' | 'rejected') => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Check for existing session
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      setUser(JSON.parse(savedUser));
    }
    setIsLoading(false);
  }, []);

  const login = async (email: string, provider: 'google') => {
    setIsLoading(true);
    // Simulate API call
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    const userData: User = {
      id: '1',
      email,
      name: 'Insoma Rangel',
      avatar: 'IR',
      role: 'owner',
      shopId: 'shop-1',
      registrationStatus: 'approved'
    };
    
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
    setIsLoading(false);
  };

  const register = async (email: string, name: string, role: 'owner' | 'customer') => {
    setIsLoading(true);
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    const userData: User = {
      id: Date.now().toString(),
      email,
      name,
      avatar: name.split(' ').map(n => n[0]).join('').toUpperCase(),
      role,
      registrationStatus: role === 'owner' ? 'pending' : undefined
    };
    
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
    setIsLoading(false);
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('user');
  };

  const updateRegistrationStatus = (status: 'pending' | 'approved' | 'rejected') => {
    if (user) {
      const updatedUser = { ...user, registrationStatus: status };
      setUser(updatedUser);
      localStorage.setItem('user', JSON.stringify(updatedUser));
    }
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated: !!user, 
      isLoading, 
      login, 
      logout, 
      register,
      updateRegistrationStatus 
    }}>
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
