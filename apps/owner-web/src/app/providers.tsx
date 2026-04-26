'use client';

import { ReactNode } from 'react';
import { AuthProvider } from '@/app/contexts/AuthContext';
import { NotificationProvider } from '@/app/contexts/NotificationContext';
import { QueueProvider } from '@/app/contexts/QueueContext';
import { StaffProvider } from '@/app/contexts/StaffContext';
import { Toaster } from 'sonner';
import { GoogleOAuthProvider } from '@react-oauth/google';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '795576483722-g733gnnvaoi0lad56u2bb4vgco7ag4n4.apps.googleusercontent.com';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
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
