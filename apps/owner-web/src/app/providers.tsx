'use client';

import { ReactNode } from 'react';
import { AuthProvider } from '@/app/contexts/AuthContext';
import { NotificationProvider } from '@/app/contexts/NotificationContext';
import { QueueProvider } from '@/app/contexts/QueueContext';
import { StaffProvider } from '@/app/contexts/StaffContext';
import { Toaster } from 'sonner';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <NotificationProvider>
        <QueueProvider>
          <StaffProvider>
            {children}
            <Toaster />
          </StaffProvider>
        </QueueProvider>
      </NotificationProvider>
    </AuthProvider>
  );
}
