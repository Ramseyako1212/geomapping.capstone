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
  Zap,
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
    <div className="h-screen bg-slate-950 text-slate-100 flex flex-col font-sans overflow-hidden">
      {/* Mobile Header - Glassmorphic */}
      <header className="bg-slate-900/50 backdrop-blur-md border-b border-white/5 flex-shrink-0 z-50">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-tr from-teal-500 to-emerald-400 rounded-xl flex items-center justify-center shadow-lg shadow-teal-500/20">
              <Zap size={20} className="text-white fill-white" />
            </div>
            <div>
              <div className="text-sm font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-teal-400 to-emerald-300">NEXUS</div>
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Owner Hub</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/owner-dashboard/notifications"
              className="p-2.5 bg-white/5 hover:bg-white/10 border border-white/5 rounded-xl relative active:scale-95 transition-all"
            >
              <Bell size={18} className="text-slate-300" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] bg-red-500 rounded-full flex items-center justify-center text-white text-[10px] font-bold shadow-lg shadow-red-500/30 ring-2 ring-slate-900">
                  {unreadCount}
                </span>
              )}
            </Link>
            <div className="w-10 h-10 bg-gradient-to-br from-slate-700 to-slate-800 border border-white/10 rounded-full flex items-center justify-center shadow-inner">
              <span className="text-white font-bold text-xs tracking-wider">{user?.avatar || 'AI'}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content - Scrollable */}
      <main className="flex-1 overflow-y-auto bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-black">
        <div className="p-4 pb-24">
          {children}
        </div>
      </main>

      {/* Bottom Navigation - Fixed Glassmorphic */}
      <nav className="absolute bottom-0 w-full bg-slate-900/80 backdrop-blur-xl border-t border-white/10 pb-safe z-50">
        <div className="flex items-center justify-around px-2 py-3">
          {navItems.map((item) => (
            <Link
              key={item.path}
              href={item.path}
              className={`flex flex-col items-center gap-1.5 px-3 py-1.5 rounded-2xl min-w-[64px] transition-all duration-300 ${
                isActive(item.path)
                  ? 'text-teal-400 scale-105'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <div className={`relative ${isActive(item.path) ? 'drop-shadow-[0_0_8px_rgba(45,212,191,0.5)]' : ''}`}>
                <item.icon
                  size={22}
                  strokeWidth={isActive(item.path) ? 2.5 : 2}
                  className={isActive(item.path) ? "text-teal-400" : ""}
                />
              </div>
              <span className={`text-[9px] font-black tracking-wider uppercase ${isActive(item.path) ? 'text-teal-400' : 'text-slate-500'}`}>
                {item.label}
              </span>
            </Link>
          ))}
        </div>
      </nav>

      {requiresShopSetup ? (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 rounded-3xl border border-white/10 p-6 shadow-2xl">
            <div className="flex items-start gap-4 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center flex-shrink-0">
                <AlertCircle size={24} className="text-amber-400" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white tracking-tight">Configuration Required</h3>
                <p className="text-sm text-slate-400 mt-1 leading-relaxed">
                  {shopSetupReason === 'rejected'
                    ? 'Your previous submission was rejected. Please update your shop details and resubmit.'
                    : 'System requires initial parameter calibration. Complete shop setup to proceed.'}
                </p>
              </div>
            </div>
            <button
              onClick={() => router.replace('/shop-setup')}
              className="w-full bg-gradient-to-r from-teal-500 to-emerald-400 text-white py-3.5 rounded-2xl text-sm font-black uppercase tracking-wider hover:from-teal-400 hover:to-emerald-300 active:scale-[0.98] transition-all shadow-lg shadow-teal-500/20"
            >
              Initialize Setup
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
