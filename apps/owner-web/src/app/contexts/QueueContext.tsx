'use client';

import { createContext, useContext, useState, ReactNode } from 'react';

export interface QueueItem {
  id: string;
  customer: string;
  vehicle: string;
  service: string;
  time: string;
  status: 'waiting' | 'on-site' | 'in-progress' | 'completed' | 'no-show';
  location: string;
  distance: string;
  phone: string;
  waitDuration: number;
  isPriority?: boolean;
  isVIP?: boolean;
  isWalkIn?: boolean;
  assignedWorker?: string;
  arrivedAt?: Date;
  serviceStartedAt?: Date;
  serviceCompletedAt?: Date;
  noShowReason?: string;
  pointsAwarded?: number;
}

interface QueueContextType {
  queue: QueueItem[];
  addWalkIn: (customer: Omit<QueueItem, 'id' | 'waitDuration' | 'status'>) => void;
  updateStatus: (id: string, status: QueueItem['status']) => void;
  markArrived: (id: string) => void;
  markNoShow: (id: string, reason: string) => void;
  assignWorker: (id: string, workerName: string) => void;
  startService: (id: string) => void;
  completeService: (id: string, pointsAwarded?: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  togglePriority: (id: string) => void;
  toggleVIP: (id: string) => void;
}

const QueueContext = createContext<QueueContextType | undefined>(undefined);

const initialQueue: QueueItem[] = [
  { id: '1', customer: 'John Doe', vehicle: 'Toyota Camry', service: 'Premium Wash', time: '10:30 AM', status: 'in-progress', location: '123 Main St', distance: '2.5 miles', phone: '555-1234', waitDuration: 25, assignedWorker: 'David Chen' },
  { id: '2', customer: 'Jane Smith', vehicle: 'Honda Civic', service: 'Basic Wash', time: '11:00 AM', status: 'waiting', location: '456 Elm St', distance: '1.2 miles', phone: '555-5678', waitDuration: 15, isPriority: true },
  { id: '3', customer: 'Mike Johnson', vehicle: 'Ford F-150', service: 'Deluxe Wash', time: '11:30 AM', status: 'waiting', location: '789 Oak St', distance: '3.8 miles', phone: '555-9012', waitDuration: 10 },
];

export function QueueProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<QueueItem[]>(initialQueue);

  const addWalkIn = (customer: Omit<QueueItem, 'id' | 'waitDuration' | 'status'>) => {
    const newItem: QueueItem = {
      ...customer,
      id: Date.now().toString(),
      status: 'waiting',
      waitDuration: 0,
      isWalkIn: true
    };
    setQueue(prev => [...prev, newItem]);
  };

  const updateStatus = (id: string, status: QueueItem['status']) => {
    setQueue(prev =>
      prev.map(item => item.id === id ? { ...item, status } : item)
    );
  };

  const markArrived = (id: string) => {
    setQueue(prev =>
      prev.map(item => 
        item.id === id 
          ? { ...item, status: 'on-site', arrivedAt: new Date() } 
          : item
      )
    );
  };

  const markNoShow = (id: string, reason: string) => {
    setQueue(prev =>
      prev.map(item => 
        item.id === id 
          ? { ...item, status: 'no-show', noShowReason: reason } 
          : item
      )
    );
  };

  const assignWorker = (id: string, workerName: string) => {
    setQueue(prev =>
      prev.map(item => 
        item.id === id 
          ? { ...item, assignedWorker: workerName } 
          : item
      )
    );
  };

  const startService = (id: string) => {
    setQueue(prev =>
      prev.map(item => 
        item.id === id 
          ? { ...item, status: 'in-progress', serviceStartedAt: new Date() } 
          : item
      )
    );
  };

  const completeService = (id: string, pointsAwarded?: number) => {
    setQueue(prev =>
      prev.map(item => 
        item.id === id 
          ? { 
              ...item, 
              status: 'completed', 
              serviceCompletedAt: new Date(),
              pointsAwarded 
            } 
          : item
      )
    );
  };

  const reorderQueue = (fromIndex: number, toIndex: number) => {
    setQueue(prev => {
      const newQueue = [...prev];
      const [moved] = newQueue.splice(fromIndex, 1);
      newQueue.splice(toIndex, 0, moved);
      return newQueue;
    });
  };

  const togglePriority = (id: string) => {
    setQueue(prev =>
      prev.map(item => 
        item.id === id 
          ? { ...item, isPriority: !item.isPriority } 
          : item
      )
    );
  };

  const toggleVIP = (id: string) => {
    setQueue(prev =>
      prev.map(item => 
        item.id === id 
          ? { ...item, isVIP: !item.isVIP } 
          : item
      )
    );
  };

  return (
    <QueueContext.Provider value={{
      queue,
      addWalkIn,
      updateStatus,
      markArrived,
      markNoShow,
      assignWorker,
      startService,
      completeService,
      reorderQueue,
      togglePriority,
      toggleVIP
    }}>
      {children}
    </QueueContext.Provider>
  );
}

export function useQueue() {
  const context = useContext(QueueContext);
  if (context === undefined) {
    throw new Error('useQueue must be used within a QueueProvider');
  }
  return context;
}
