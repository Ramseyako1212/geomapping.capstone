'use client';

import { ReactNode } from 'react';
import { AuthProvider } from '@/app/contexts/AuthContext';
import { NotificationProvider } from '@/app/contexts/NotificationContext';
import { QueueProvider } from '@/app/contexts/QueueContext';
import { StaffProvider } from '@/app/contexts/StaffContext';
import { Toaster } from 'sonner';
import { GoogleOAuthProvider } from '@react-oauth/google';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';

export function Providers({ children }: { children: ReactNode }) {
  if (!GOOGLE_CLIENT_ID) {
    console.warn('[auth] NEXT_PUBLIC_GOOGLE_CLIENT_ID is not set');
  }
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID || 'missing-google-client-id'}>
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
    </GoogleOAuthProvider>
  );
}
