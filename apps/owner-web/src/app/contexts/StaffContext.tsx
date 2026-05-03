'use client';

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { useAuth } from './AuthContext';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

// ── Staff shape aligned with the backend `employees` table ───────────────
export interface Staff {
  id: string;             // employee_id
  name: string;           // full_name
  role: string;           // position
  email: string;
  phone: string;
  avatar: string;         // initials computed from full_name
  status: 'available' | 'busy' | 'offline' | 'break';
  tasksCompleted: number; // productivity_score proxy
  tasksAssigned: number;
  efficiency: number;
  shiftStart: string;
  shiftEnd: string;
  rating: number;
  currentTask?: string;
  photoUrl?: string;
  // raw backend fields
  is_active: boolean;
  productivity_score: number;
  assigned_task: string | null;
}

interface StaffContextType {
  staff: Staff[];
  isLoading: boolean;
  error: string | null;
  refreshStaff: () => Promise<void>;
  addStaff: (member: Omit<Staff, 'id' | 'tasksCompleted' | 'tasksAssigned' | 'efficiency' | 'rating' | 'assigned_task'>) => void;
  updateStaff: (id: string, updates: Partial<Staff>) => void;
  deleteStaff: (id: string) => void;
  getAvailableStaff: () => Staff[];
}

// ── Map a raw backend employee → Staff ───────────────────────────────────
function formatEmployee(emp: any): Staff {
  const initials = (emp.full_name || 'NA')
    .split(' ')
    .map((n: string) => n[0] ?? '')
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return {
    id: emp.employee_id,
    name: emp.full_name,
    role: emp.position || 'Staff',
    email: '',
    phone: emp.contact_number || '',
    avatar: initials,
    status: emp.assigned_task ? 'busy' : (emp.is_active ? 'available' : 'offline'),
    tasksCompleted: 0,
    tasksAssigned: 0,
    efficiency: Math.round((emp.productivity_score ?? 0) * 10),
    shiftStart: '8:00 AM',
    shiftEnd: '5:00 PM',
    rating: Math.min(5, (emp.productivity_score ?? 0) / 2),
    is_active: emp.is_active,
    productivity_score: emp.productivity_score ?? 0,
    assigned_task: emp.assigned_task ?? null,
  };
}

const StaffContext = createContext<StaffContextType | undefined>(undefined);

export function StaffProvider({ children }: { children: ReactNode }) {
  const { token, user } = useAuth();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Fetch staff from API ──────────────────────────────────────────────
  const refreshStaff = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/owner/staff?active_only=true`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to fetch staff');
      }
      const data = await res.json();
      setStaff((data.employees ?? []).map(formatEmployee));
    } catch (e: any) {
      setError(e.message);
      console.error('[StaffContext] fetch error:', e);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  // ── Initial load ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!token || user?.role !== 'owner') return;
    refreshStaff();
  }, [token, user?.role, refreshStaff]);

  // ── Local helpers ─────────────────────────────────────────────────────
  const addStaff = useCallback((_member: any) => {
    // After creating via the add-staff page, just refresh
    refreshStaff();
  }, [refreshStaff]);

  const updateStaff = useCallback((id: string, updates: Partial<Staff>) => {
    setStaff(prev =>
      prev.map(member => member.id === id ? { ...member, ...updates } : member)
    );
  }, []);

  const deleteStaff = useCallback((id: string) => {
    setStaff(prev => prev.filter(member => member.id !== id));
  }, []);

  const getAvailableStaff = useCallback(() => {
    return staff.filter(member => member.status === 'available');
  }, [staff]);

  return (
    <StaffContext.Provider value={{
      staff,
      isLoading,
      error,
      refreshStaff,
      addStaff,
      updateStaff,
      deleteStaff,
      getAvailableStaff,
    }}>
      {children}
    </StaffContext.Provider>
  );
}

export function useStaff() {
  const context = useContext(StaffContext);
  if (context === undefined) {
    throw new Error('useStaff must be used within a StaffProvider');
  }
  return context;
}
