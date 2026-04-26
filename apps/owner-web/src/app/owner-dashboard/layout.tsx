'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Users,
  UserCog,
  Store,
  Settings,
  Bell,
  AlertCircle,
} from 'lucide-react';
import { useNotifications } from '@/app/contexts/NotificationContext';
import { useAuth } from '@/app/contexts/AuthContext';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { unreadCount } = useNotifications();
  const { user, token, isLoading: authLoading, logout } = useAuth();
  const [isCheckingOwnerFlow, setIsCheckingOwnerFlow] = useState(false);
  const [requiresShopSetup, setRequiresShopSetup] = useState(false);
  const [shopSetupReason, setShopSetupReason] = useState<'missing' | 'rejected'>('missing');
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  useEffect(() => {
    if (authLoading || !user || !token) return;
    if (user.role !== 'owner') return;

    let isMounted = true;
    const enforceOwnerFlow = async () => {
      setIsCheckingOwnerFlow(true);
      try {
        const response = await fetch(`${API_URL}/owners/shop-registration`, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          cache: 'no-store',
        });

        const data = await response.json();
        if (!response.ok) {
          if (response.status === 401) {
            logout();
            router.replace('/login');
            return;
          }
          throw new Error(data.error || 'Failed to load owner registration status');
        }

        const latest = data.latest_shop_registration;
        const status = latest?.status;

        if (!latest) {
          if (!isMounted) return;
          setShopSetupReason('missing');
          setRequiresShopSetup(true);
          return;
        }

        if (status === 'pending' || status === 'under_review') {
          router.replace('/pending-approval');
          return;
        }

        if (status === 'rejected') {
          if (!isMounted) return;
          setShopSetupReason('rejected');
          setRequiresShopSetup(true);
          return;
        }

        // approved
        if (!isMounted) return;
        setRequiresShopSetup(false);
      } catch (error) {
        // Fail closed: require owner to complete shop setup again.
        if (!isMounted) return;
        setShopSetupReason('missing');
        setRequiresShopSetup(true);
      } finally {
        if (isMounted) setIsCheckingOwnerFlow(false);
      }
    };

    enforceOwnerFlow();

    return () => {
      isMounted = false;
    };
  }, [API_URL, authLoading, logout, router, token, user]);

  const navItems = [
    { path: '/owner-dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { path: '/owner-dashboard/operations', icon: Users, label: 'Queue' },
    { path: '/owner-dashboard/workforce', icon: UserCog, label: 'Staff' },
    { path: '/owner-dashboard/shop-profile', icon: Store, label: 'Shop' },
    { path: '/owner-dashboard/settings', icon: Settings, label: 'Settings' },
  ];

  const isActive = (path: string) => {
    if (path === '/owner-dashboard') {
      return pathname === '/owner-dashboard';
    }
    return pathname.startsWith(path);
  };

  if (isCheckingOwnerFlow) {
    return (
      <div className="h-screen bg-gray-50 flex items-center justify-center">
        <div className="bg-white border border-gray-200 rounded-2xl px-6 py-5 text-sm text-gray-600 shadow-sm">
          Checking owner registration status...
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-gray-50 flex flex-col">
      {/* Mobile Header - Compact */}
      <header className="bg-white border-b border-gray-200 flex-shrink-0">
        <div className="flex items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-teal-500 rounded-xl flex items-center justify-center">
              <span className="text-white font-bold text-base">C</span>
            </div>
            <div>
              <div className="text-xs font-bold leading-tight">CARWASH</div>
              <div className="text-[10px] text-gray-500">Owner Dashboard</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/owner-dashboard/notifications"
              className="p-2 hover:bg-gray-100 rounded-lg relative active:scale-95 transition-transform"
            >
              <Bell size={20} className="text-gray-600" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[18px] h-[18px] bg-red-500 rounded-full flex items-center justify-center text-white text-[10px] font-bold px-1">
                  {unreadCount}
                </span>
              )}
            </Link>
            <div className="w-9 h-9 bg-teal-500 rounded-full flex items-center justify-center">
              <span className="text-white font-bold text-xs">{user?.avatar || 'IR'}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content - Scrollable */}
      <main className="flex-1 overflow-y-auto">
        <div className="p-4 pb-20">
          {children}
        </div>
      </main>

      {/* Bottom Navigation - Fixed */}
      <nav className="bg-white border-t border-gray-200 flex-shrink-0">
        <div className="flex items-center justify-around px-2 py-2 pb-3">
          {navItems.map((item) => (
            <Link
              key={item.path}
              href={item.path}
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl min-w-[60px] transition-all ${
                isActive(item.path)
                  ? 'text-teal-600'
                  : 'text-gray-400'
              }`}
            >
              <item.icon
                size={24}
                strokeWidth={isActive(item.path) ? 2.5 : 2}
              />
              <span className={`text-[10px] font-semibold ${isActive(item.path) ? 'text-teal-600' : 'text-gray-500'}`}>
                {item.label}
              </span>
            </Link>
          ))}
        </div>
      </nav>

      {requiresShopSetup ? (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 p-5 shadow-xl">
            <div className="flex items-start gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center">
                <AlertCircle size={20} className="text-amber-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Shop Registration Required</h3>
                <p className="text-xs text-gray-500 mt-1">
                  {shopSetupReason === 'rejected'
                    ? 'Your previous submission was rejected. Please update your shop details and resubmit.'
                    : 'Before using owner dashboard features, complete your shop registration first.'}
                </p>
              </div>
            </div>
            <button
              onClick={() => router.replace('/shop-setup')}
              className="w-full bg-teal-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-teal-700 transition-colors"
            >
              Continue to Shop Registration
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
