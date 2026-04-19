"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  Grid2x2, 
  MapPin, 
  Users, 
  UserCog, 
  Settings as SettingsIcon, 
  LogOut, 
  Search, 
  Bell, 
  User, 
  Zap, 
  Droplets, 
  Coins, 
  Megaphone,
  ChevronRight
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: Grid2x2 },
  { href: "/dashboard/network", label: "Network", icon: MapPin, sublabel: "NODE DISTRIBUTION" },
  { href: "/dashboard/announcements", label: "Announcements", icon: Megaphone },
  { href: "/dashboard/approvals", label: "Approvals", icon: Users },
  { href: "/dashboard/users", label: "Platform Users", icon: UserCog },
  { href: "/dashboard/peestation", label: "Pee Station", icon: Droplets },
  { href: "/dashboard/pesovendo", label: "Peso Vendo", icon: Coins },
  { href: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const isActive = (path: string) => {
    if (path === "/dashboard") {
      return pathname === "/dashboard";
    }
    return pathname.startsWith(path);
  };

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <div className="w-80 bg-white border-r border-gray-200 flex flex-col">
        {/* Logo */}
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center">
              <Zap className="w-7 h-7 text-white fill-white" />
            </div>
            <div>
              <div className="font-bold text-xl tracking-tight text-slate-900">WASHQUEUE</div>
              <div className="text-xs text-gray-500 tracking-wide">NEGROS HUB</div>
            </div>
          </div>
        </div>

        {/* Command Nexus */}
        <div className="px-6 py-4">
          <div className="text-xs text-gray-300 tracking-widest font-semibold uppercase">Command Nexus</div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all group ${
                  active
                    ? "bg-blue-50 text-blue-600"
                    : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                  active ? "bg-blue-600" : "bg-transparent group-hover:bg-gray-100"
                }`}>
                  <Icon className={`w-5 h-5 ${active ? "text-white" : "text-gray-500"}`} />
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-sm">{item.label}</div>
                  {item.sublabel && (
                    <div className="text-[10px] text-blue-500 font-bold tracking-wide uppercase">
                      {item.sublabel}
                    </div>
                  )}
                </div>
                {active && <div className="w-1.5 h-1.5 bg-blue-600 rounded-full" />}
              </Link>
            );
          })}
        </nav>

        {/* Sign Out */}
        <div className="p-4 border-t border-gray-100">
          <Link href="/" className="flex items-center gap-3 px-4 py-3 text-gray-500 hover:bg-gray-50 rounded-xl transition-all w-full">
            <LogOut className="w-5 h-5" />
            <span className="font-semibold text-sm">Sign Out</span>
          </Link>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-8 py-4">
          <div className="flex items-center justify-between">
            {/* Search */}
            <div className="flex-1 max-w-md">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search global network..."
                  className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                />
              </div>
            </div>

            {/* User Actions */}
            <div className="flex items-center gap-4">
              <button className="relative p-2 hover:bg-gray-50 rounded-lg transition-colors">
                <Bell className="w-5 h-5 text-gray-600" />
                <div className="absolute top-2.5 right-2.5 w-2 h-2 bg-red-500 rounded-full border-2 border-white" />
              </button>
              <div className="flex items-center gap-3 pl-4 border-l border-gray-200">
                <div className="text-right">
                  <div className="font-semibold text-sm text-slate-900">Demo Administrator</div>
                  <div className="text-[10px] text-gray-500 font-bold tracking-widest uppercase">Super Admin</div>
                </div>
                <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center shadow-sm">
                  <User className="w-5 h-5 text-white" />
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto bg-[#F8FAFC]">
          {children}
        </main>
      </div>
    </div>
  );
}
          {children}
        </div>
      </main>
    </div>
  );
}
