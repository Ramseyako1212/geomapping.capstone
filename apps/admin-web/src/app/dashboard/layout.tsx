"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { 
  Grid2x2, 
  MapPin, 
  UserCog, 
  Settings as SettingsIcon, 
  LogOut, 
  Layers,
  Megaphone,
  Loader2,
  Car,
  LayoutGrid,
  ShieldAlert,
  History,
  AlertTriangle,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import WashQueueLogo from "@/components/WashQueueLogo";
import AdminNotificationBell from "@/components/AdminNotificationBell";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: Grid2x2 },
  { href: "/dashboard/network", label: "Facilities", icon: MapPin },
  { href: "/dashboard/announcements", label: "Announcements", icon: Megaphone },
  { href: "/dashboard/approvals", label: "Carwash Shops", icon: Car, sublabel: "APPROVAL" },
  { href: "/dashboard/users", label: "Platform Users", icon: UserCog },
  { href: "/dashboard/infrastructure", label: "Add-on Map Layers", icon: Layers, sublabel: "RESTROOMS & VENDO" },
  { href: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
  { href: "/dashboard/settings/maintenance", label: "Maintenance", icon: ShieldAlert, sublabel: "PAUSE APP" },
  { href: "/dashboard/logs", label: "Activity Logs", icon: History, sublabel: "BOOKINGS & SYSTEM" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = React.useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, isLoading, logout } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    if (isAuthenticated) return;
    const hasStoredSession =
      typeof window !== "undefined" &&
      !!localStorage.getItem("admin_token") &&
      !!localStorage.getItem("admin_user");
    if (!hasStoredSession) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, router]);

  const activeNavHref = (() => {
    let best: string | null = null;
    for (const item of NAV_ITEMS) {
      const href = item.href;
      const matches =
        href === "/dashboard"
          ? pathname === "/dashboard"
          : pathname === href || pathname.startsWith(`${href}/`);
      if (matches && (!best || href.length > best.length)) {
        best = href;
      }
    }
    return best;
  })();

  const isActive = (path: string) => activeNavHref === path;
  const isFullBleedMap = pathname.startsWith("/dashboard/network");

  const handleLogout = (e: React.MouseEvent) => {
    e.preventDefault();
    setShowLogoutConfirm(true);
  };

  const confirmLogout = () => {
    setShowLogoutConfirm(false);
    logout();
    router.push("/");
  };

  if (isLoading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#f0fdfa]">
        <Loader2 className="w-10 h-10 animate-spin text-teal-600" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="admin-app flex h-screen overflow-hidden text-slate-900 relative">
      {/* Mobile Toggle */}
      <button 
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="lg:hidden fixed bottom-6 right-6 z-50 w-12 h-12 brand-gradient-surface bg-gradient-to-br from-[#065f46] via-[#0d9488] to-[#1e3a8a] text-white rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-all"
      >
        <LayoutGrid className="w-5 h-5 text-white" />
      </button>

      {/* Sidebar - Synced WashQueue Brand Identity */}
      <aside className={`
        fixed inset-y-0 left-0 z-40 w-64 lg:w-72 glass-nav flex flex-col transition-transform duration-300 lg:static lg:translate-x-0 bg-white
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
        {/* Brand Identity Banner — Synced with WashQueue Website/PWA Gradient */}
        <div className="p-4 m-3 mb-2 rounded-2xl brand-gradient-surface bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#1e3a8a] shadow-md shadow-teal-900/15">
          <div className="flex items-center gap-3.5">
            <div className="p-1 bg-white/95 rounded-full shadow-xs shrink-0">
              <WashQueueLogo size={36} />
            </div>
            <div>
              <div className="font-extrabold text-base tracking-tight text-white">WASHQUEUE</div>
              <div className="text-[11px] text-teal-100 font-semibold tracking-wider uppercase">Admin Portal</div>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <div className="px-5 pt-2 pb-1">
          <div className="text-[11px] text-teal-700 tracking-wider font-extrabold uppercase">Navigation</div>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto scrollbar-hide py-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsSidebarOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all duration-150 group ${
                  active
                    ? "brand-gradient-surface bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#1e3a8a] text-white font-semibold shadow-md shadow-teal-600/20"
                    : "text-slate-700 hover:text-teal-800 hover:bg-teal-50/80"
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-teal-50 border border-teal-100 text-teal-700 group-hover:bg-teal-100 group-hover:text-teal-800"
                }`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className={`text-sm font-semibold tracking-normal truncate ${active ? "text-white" : "text-slate-800"}`}>
                    {item.label}
                  </div>
                  {item.sublabel && (
                    <div className={`text-[10px] font-bold tracking-wide uppercase mt-0.5 ${
                      active ? "text-teal-100" : "text-teal-600/80"
                    }`}>
                      {item.sublabel}
                    </div>
                  )}
                </div>
                {active && <div className="w-1.5 h-4 bg-white rounded-full" />}
              </Link>
            );
          })}
        </nav>

        {/* Account */}
        <div className="p-3 mt-auto border-t border-teal-100 bg-gradient-to-r from-teal-50/60 to-blue-50/60">
          <button 
            onClick={handleLogout}
            className="flex items-center gap-3 px-3.5 py-2 text-slate-700 hover:text-red-700 hover:bg-red-50 rounded-xl transition-all w-full text-left group"
          >
            <div className="w-8 h-8 rounded-lg bg-white border border-teal-200/80 flex items-center justify-center text-teal-700 group-hover:bg-red-100 group-hover:border-red-200 group-hover:text-red-700 transition-colors shadow-2xs">
              <LogOut className="w-4 h-4" />
            </div>
            <span className="font-bold text-sm">Log out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Overlay */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-30 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="px-5 md:px-6 py-3 flex items-center justify-between border-b border-teal-500/20 bg-white/90 backdrop-blur-md z-10 shadow-2xs">
          <div className="md:hidden flex items-center gap-3">
            <WashQueueLogo size={32} />
            <div className="font-extrabold text-base tracking-tight text-teal-900">WASHQUEUE</div>
          </div>

          <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-teal-50 border border-teal-200/80">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-bold text-teal-800 tracking-wide uppercase">
              WashQueue Control Center
            </span>
          </div>

          <div className="flex items-center gap-4 ml-auto">
            <AdminNotificationBell />
            
            <div className="flex items-center gap-3 md:gap-3.5 md:pl-5 md:border-l md:border-slate-200">
              <div className="text-right hidden sm:block">
                <div className="font-bold text-sm text-slate-900">{user?.full_name}</div>
                <div className="text-[11px] text-teal-700 font-bold uppercase tracking-wider">
                  {user?.role}
                </div>
              </div>
              <div className="w-9 h-9 md:w-10 md:h-10 brand-gradient-surface bg-gradient-to-br from-[#065f46] via-[#0d9488] to-[#1e3a8a] rounded-xl flex items-center justify-center text-white font-bold text-sm shadow-sm shadow-teal-700/20">
                {user?.avatar || user?.full_name?.[0]}
              </div>
            </div>
          </div>
        </header>

        {/* Dynamic Canvas */}
        <main
          className={`flex-1 min-h-0 bg-transparent animate-in ${
            isFullBleedMap
              ? "flex flex-col overflow-hidden"
              : "overflow-auto"
          }`}
        >
          {children}
        </main>
      </div>

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="glass-card w-full max-w-md p-6 space-y-4 bg-white">
            <div className="flex items-center gap-3 text-amber-600">
              <AlertTriangle size={20} />
              <h2 className="text-lg font-bold text-slate-900">Log Out</h2>
            </div>
            <p className="text-sm text-slate-600">
              Are you sure you want to log out of the admin dashboard?
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-xs font-semibold uppercase tracking-wider text-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold uppercase tracking-wider transition-colors"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
