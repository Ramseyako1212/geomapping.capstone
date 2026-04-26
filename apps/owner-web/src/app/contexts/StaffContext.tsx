'use client';

import { createContext, useContext, useState, ReactNode } from 'react';

export interface Staff {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  avatar: string;
  status: 'available' | 'busy' | 'offline' | 'break';
  tasksCompleted: number;
  tasksAssigned: number;
  efficiency: number;
  shiftStart: string;
  shiftEnd: string;
  rating: number;
  currentTask?: string;
  photoUrl?: string;
}

interface StaffContextType {
  staff: Staff[];
  addStaff: (member: Omit<Staff, 'id' | 'tasksCompleted' | 'tasksAssigned' | 'efficiency' | 'rating'>) => void;
  updateStaff: (id: string, updates: Partial<Staff>) => void;
  deleteStaff: (id: string) => void;
  getAvailableStaff: () => Staff[];
}

const StaffContext = createContext<StaffContextType | undefined>(undefined);

const initialStaff: Staff[] = [
  { id: '1', name: 'Michael Chen', role: 'Wash Specialist', email: 'michael@carwash.com', phone: '555-0101', avatar: 'MC', status: 'available', tasksCompleted: 12, tasksAssigned: 15, efficiency: 95, shiftStart: '8:00 AM', shiftEnd: '4:00 PM', rating: 4.9 },
  { id: '2', name: 'Sarah Johnson', role: 'Detailing Expert', email: 'sarah@carwash.com', phone: '555-0102', avatar: 'SJ', status: 'available', tasksCompleted: 8, tasksAssigned: 10, efficiency: 88, shiftStart: '9:00 AM', shiftEnd: '5:00 PM', rating: 4.8 },
  { id: '3', name: 'David Martinez', role: 'Wash Specialist', email: 'david@carwash.com', phone: '555-0103', avatar: 'DM', status: 'break', tasksCompleted: 10, tasksAssigned: 12, efficiency: 92, shiftStart: '8:00 AM', shiftEnd: '4:00 PM', rating: 4.7 },
  { id: '4', name: 'Emily Brown', role: 'Quality Inspector', email: 'emily@carwash.com', phone: '555-0104', avatar: 'EB', status: 'available', tasksCompleted: 15, tasksAssigned: 16, efficiency: 98, shiftStart: '7:00 AM', shiftEnd: '3:00 PM', rating: 5.0 },
];

export function StaffProvider({ children }: { children: ReactNode }) {
  const [staff, setStaff] = useState<Staff[]>(initialStaff);

  const addStaff = (member: Omit<Staff, 'id' | 'tasksCompleted' | 'tasksAssigned' | 'efficiency' | 'rating'>) => {
    const newMember: Staff = {
      ...member,
      id: Date.now().toString(),
      tasksCompleted: 0,
      tasksAssigned: 0,
      efficiency: 0,
      rating: 0
    };
    setStaff(prev => [...prev, newMember]);
  };

  const updateStaff = (id: string, updates: Partial<Staff>) => {
    setStaff(prev =>
      prev.map(member => member.id === id ? { ...member, ...updates } : member)
    );
  };

  const deleteStaff = (id: string) => {
    setStaff(prev => prev.filter(member => member.id !== id));
  };

  const getAvailableStaff = () => {
    return staff.filter(member => member.status === 'available');
  };

  return (
    <StaffContext.Provider value={{
      staff,
      addStaff,
      updateStaff,
      deleteStaff,
      getAvailableStaff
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
