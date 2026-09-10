"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { 
  Grid2x2, 
  MapPin, 
  Users, 
  UserCog, 
  Settings as SettingsIcon, 
  LogOut, 
  Search, 
  User, 
  Zap, 
  Layers,
  Megaphone,
  Loader2,
  Car,
  LayoutGrid,
  ShieldAlert,
  History,
  CalendarCheck,
  AlertTriangle,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import AdminNotificationBell from "@/components/AdminNotificationBell";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: Grid2x2 },
  { href: "/dashboard/network", label: "Facilities", icon: MapPin },
  { href: "/dashboard/announcements", label: "Announcements", icon: Megaphone },
  { href: "/dashboard/approvals", label: "Carwash Shops", icon: Car, sublabel: "APPROVAL" },
  { href: "/dashboard/users", label: "Platform Users", icon: UserCog },
  { href: "/dashboard/infrastructure", label: "Add-on Map Layers", icon: Layers, sublabel: "RESTROOMS & VENDO" },
  { href: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
  { href: "/dashboard/settings/maintenance", label: "Maintenance", icon: ShieldAlert, sublabel: "SYSTEM LOCKDOWN" },
  { href: "/dashboard/bookings", label: "Booking Logs", icon: CalendarCheck, sublabel: "APPOINTMENTS" },
  { href: "/dashboard/logs", label: "System Logs", icon: History, sublabel: "AUDIT TRAIL" },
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
    if (!isLoading && !isAuthenticated) {
      router.push("/");
    }
  }, [isLoading, isAuthenticated, router]);

  /** Only the most specific nav path is active (avoids Settings + Maintenance both lit). */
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
      <div className="flex h-screen w-screen items-center justify-center bg-[#0F172A]">
        <Loader2 className="w-12 h-12 animate-spin text-teal-500" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="admin-app flex h-screen overflow-hidden text-white selection:bg-teal-500/30 relative">
      {/* Mobile Toggle */}
      <button 
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="lg:hidden fixed bottom-6 right-6 z-50 w-14 h-14 bg-teal-500 rounded-full flex items-center justify-center shadow-2xl shadow-teal-500/40 active:scale-95 transition-all"
      >
        <LayoutGrid className="w-6 h-6 text-white" />
      </button>

      {/* Sidebar - Glassmorphism Navigation */}
      <aside className={`
        fixed inset-y-0 left-0 z-40 w-64 lg:w-72 glass-nav flex flex-col transition-transform duration-500 lg:static lg:translate-x-0
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
        {/* Brand Identity */}
        <div className="p-4 mb-1">
          <div className="flex items-center gap-4 group">
            <div className="w-11 h-11 bg-white rounded-2xl flex items-center justify-center shadow-2xl shadow-teal-500/20 group-hover:scale-105 transition-transform">
              <Zap className="w-7 h-7 text-[#0D9488] fill-[#0D9488]" />
            </div>
            <div>
              <div className="font-black text-2xl tracking-tighter italic">WASHQUEUE</div>
              <div className="text-[10px] text-teal-400 font-black tracking-[0.2em] uppercase opacity-80">Precision Fleet</div>
            </div>
          </div>
        </div>

        {/* Navigation Nexus */}
        <div className="px-4 mb-1">
          <div className="text-[10px] text-white/30 tracking-[0.3em] font-black uppercase">Map Control Center</div>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto scrollbar-hide">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-4 py-2 rounded-[20px] transition-all duration-300 group ${
                  active
                    ? "bg-white/10 text-white shadow-inner"
                    : "text-white/50 hover:text-white hover:bg-white/5"
                }`}
              >
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
                  active ? "bg-teal-500 shadow-lg shadow-teal-500/40" : "bg-white/5 group-hover:bg-white/10"
                }`}>
                  <Icon className={`w-5 h-5 ${active ? "text-white" : "text-white/70"}`} />
                </div>
                <div className="flex-1">
                  <div className="font-bold text-sm tracking-tight">{item.label}</div>
                  {item.sublabel && (
                    <div className="text-[9px] text-teal-400 font-black tracking-widest uppercase mt-0.5">
                      {item.sublabel}
                    </div>
                  )}
                </div>
                {active && <div className="w-1 h-6 bg-teal-500 rounded-full" />}
              </Link>
            );
          })}
        </nav>

        {/* User Intelligence Section */}
        <div className="p-3 mt-auto border-t border-white/5 bg-black/20">
          <button 
            onClick={handleLogout}
            className="flex items-center gap-3 px-4 py-2.5 text-white/40 hover:text-red-400 hover:bg-red-500/10 rounded-2xl transition-all w-full text-left group"
          >
            <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center group-hover:bg-red-500/20 group-hover:text-red-400 transition-colors">
              <LogOut className="w-5 h-5" />
            </div>
            <span className="font-bold text-sm tracking-widest uppercase">Terminate</span>
          </button>
        </div>
      </aside>

      {/* Mobile Overlay */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-30 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Main Execution Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* High-Level Header */}
        <header className="px-4 md:px-6 py-3 flex items-center justify-between border-b border-white/5 bg-black/10 backdrop-blur-md z-10">
          <div className="flex-1 max-w-xl hidden md:block">
            <div className="relative group">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 group-focus-within:text-teal-400 transition-colors" />
              <input
                type="text"
                placeholder="Search shops and map locations…"
                className="w-full pl-12 pr-6 py-2.5 bg-white/5 border border-white/5 rounded-2xl focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:bg-white/10 text-sm transition-all placeholder:text-white/20"
              />
            </div>
          </div>

          <div className="md:hidden flex items-center gap-3">
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center">
              <Zap className="w-6 h-6 text-[#0D9488] fill-[#0D9488]" />
            </div>
            <div className="font-black text-lg italic tracking-tighter">WASHQUEUE</div>
          </div>

          <div className="flex items-center gap-4">
            <AdminNotificationBell />
            
            <div className="flex items-center gap-3 md:gap-4 md:pl-6 md:border-l md:border-white/5">
              <div className="text-right hidden sm:block">
                <div className="font-black text-sm tracking-tight">{user?.full_name}</div>
                <div className="text-[9px] text-teal-400 font-black tracking-[0.2em] uppercase opacity-60">
                  {user?.role} NODE
                </div>
              </div>
              <div className="w-10 h-10 md:w-12 md:h-12 bg-white rounded-xl md:rounded-2xl flex items-center justify-center shadow-xl shadow-teal-500/20 text-[#0D9488] font-black text-lg">
                {user?.avatar || user?.full_name?.[0]}
              </div>
            </div>
          </div>
        </header>

        {/* Dynamic Canvas — network map fills remaining height without scroll gap */}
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
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-teal-950/80 backdrop-blur-sm p-4">
          <div className="glass-card w-full max-w-md p-6 space-y-5 border border-white/10">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle size={20} />
              <h2 className="text-lg font-black italic uppercase tracking-tight">Log Out</h2>
            </div>
            <p className="text-sm text-white/70">
              Are you sure you want to log out of the admin dashboard?
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-3 bg-white/10 rounded-xl text-[10px] font-black tracking-widest uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="flex-1 py-3 rounded-xl bg-red-500 text-white text-[10px] font-black tracking-widest uppercase"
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
