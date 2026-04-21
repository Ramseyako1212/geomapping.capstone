'use client';

import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Users,
  UserCog,
  Store,
  Settings,
  Bell,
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
  const { user } = useAuth();

  const navItems = [
    { path: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { path: '/dashboard/operations', icon: Users, label: 'Queue' },
    { path: '/dashboard/workforce', icon: UserCog, label: 'Staff' },
    { path: '/dashboard/shop-profile', icon: Store, label: 'Shop' },
    { path: '/dashboard/settings', icon: Settings, label: 'Settings' },
  ];

  const isActive = (path: string) => {
    if (path === '/dashboard') {
      return pathname === '/dashboard';
    }
    return pathname.startsWith(path);
  };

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
              href="/dashboard/notifications"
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
    </div>
  );
}
