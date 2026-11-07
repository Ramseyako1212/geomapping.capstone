"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { 
  Activity, MapPin, Users, ScrollText, Zap, Megaphone, 
  ShieldCheck, Loader2, AlertCircle, ChevronRight, Layers, CalendarCheck
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import AdminOperationalAnalytics, {
  type AdminAnalyticsPayload,
} from "@/components/AdminOperationalAnalytics";
import { apiFetch } from "@/lib/api";

export default function DashboardOverview() {
  const { token } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsPayload | null>(null);
  const [recentUsers, setRecentUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const response = await apiFetch("/admin/dashboard-stats", {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        const data = await response.json();
        if (data.success) {
          setStats(data.stats);
          setAnalytics(data.analytics ?? null);
          setRecentUsers(data.recent_users);
        } else {
          setError("Couldn't load dashboard data.");
        }
      } catch (err) {
        setError("Can't reach the server. Check your connection.");
      } finally {
        setIsLoading(false);
      }
    };

    if (token) fetchStats();
  }, [token]);

  const dashboardStats = [
    {
      icon: MapPin,
      value: stats?.active_shops || "0",
      title: "ACTIVE SHOPS",
      subtitle: "Approved shops on the map",
      iconBox: "bg-teal-50 border-teal-200 text-teal-700",
      badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    {
      icon: Users,
      value: stats?.total_users || "0",
      title: "PLATFORM ACCOUNTS",
      subtitle: "Signed-up users",
      iconBox: "bg-blue-50 border-blue-200 text-blue-700",
      badge: "bg-blue-50 text-blue-700 border-blue-200",
    },
    {
      icon: ShieldCheck,
      value: stats?.pending_approvals || "0",
      title: "QUEUE REQUESTS",
      subtitle: "Waiting for approval",
      iconBox: "bg-amber-50 border-amber-200 text-amber-700",
      badge: "bg-amber-50 text-amber-700 border-amber-200",
      href: "/dashboard/approvals",
    },
    {
      icon: ScrollText,
      value: stats?.logs_24h ?? "0",
      title: "ACTIVITY LOGS",
      subtitle: "System logs (24h)",
      iconBox: "bg-indigo-50 border-indigo-200 text-indigo-700",
      badge: "bg-indigo-50 text-indigo-700 border-indigo-200",
      href: "/dashboard/logs?tab=system",
    },
    {
      icon: CalendarCheck,
      value: stats?.appointments_7d ?? "0",
      title: "BOOKINGS (7D)",
      subtitle: "Appointments this week",
      iconBox: "bg-cyan-50 border-cyan-200 text-cyan-700",
      badge: "bg-cyan-50 text-cyan-700 border-cyan-200",
      href: "/dashboard/logs?tab=bookings",
    },
  ];

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-teal-600" />
      </div>
    );
  }

  return (
    <div className="dashboard-page animate-in">
      {/* Header Section */}
      <div className="flex items-end justify-between dashboard-page-header">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-teal-100/80 border border-teal-200 text-teal-800">
            <Activity size={13} className="text-teal-700" />
            <span className="text-[11px] font-bold tracking-wider uppercase">System Status: Operational</span>
          </div>
          <h1 className="dashboard-title">Dashboard Overview</h1>
          <p className="text-slate-600 text-xs font-semibold tracking-wide">Negros Occidental · Carwash Operations</p>
        </div>
      </div>

      {error && (
        <div className="glass-card bg-red-50 border-red-200 p-4 flex items-center gap-3 text-red-700 rounded-xl">
          <AlertCircle size={20} />
          <div className="text-sm font-semibold">{error}</div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5 dashboard-grid">
        {dashboardStats.map((stat, index) => {
          const Icon = stat.icon;
          const className = "glass-card dashboard-card group hover:-translate-y-0.5 transition-all";
          const body = (
            <>
              <div className="flex items-start justify-between mb-3">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shadow-2xs ${stat.iconBox}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className={`text-[10px] font-bold tracking-wider uppercase py-0.5 px-2.5 rounded-full border ${stat.badge}`}>
                  LIVE
                </div>
              </div>
              <div>
                <div className="dashboard-stat-value mb-1">
                  {stat.value}
                </div>
                <div className="space-y-0.5">
                  <div className="text-xs font-extrabold text-teal-900 tracking-wide uppercase">{stat.title}</div>
                  <div className="text-xs text-slate-500 font-medium">{stat.subtitle}</div>
                </div>
              </div>
            </>
          );
          if ("href" in stat && stat.href) {
            return (
              <Link key={index} href={stat.href} className={className}>
                {body}
              </Link>
            );
          }
          return (
            <div key={index} className={className}>
              {body}
            </div>
          );
        })}
      </div>

      <AdminOperationalAnalytics analytics={analytics} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          <h2 className="text-xs font-extrabold text-teal-800 tracking-wider uppercase pl-1">Quick Links</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { href: "/dashboard/approvals", icon: ShieldCheck, label: "Carwash Shops", desc: "Review shop registrations" },
              { href: "/dashboard/infrastructure", icon: Layers, label: "Map Layers", desc: "Restrooms & vendo points" },
              { href: "/dashboard/network", icon: MapPin, label: "Facility Network", desc: "Manage all registered points" },
              { href: "/dashboard/announcements", icon: Megaphone, label: "Announcements", desc: "Broadcast notices to users" },
              { href: "/dashboard/logs", icon: CalendarCheck, label: "Activity Logs", desc: "Bookings and system activity" },
            ].map((link, idx) => (
              <Link key={idx} href={link.href} className="glass-card p-4 flex items-center gap-3.5 hover:-translate-y-0.5 transition-all group">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-50 to-cyan-50 border border-teal-200 flex items-center justify-center shrink-0 text-teal-700 group-hover:from-[#065f46] group-hover:to-[#0d9488] group-hover:text-white transition-all shadow-2xs">
                  <link.icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-slate-900 group-hover:text-teal-800 transition-colors">{link.label}</div>
                  <div className="text-xs text-slate-500 font-medium truncate mt-0.5">{link.desc}</div>
                </div>
                <ChevronRight className="text-teal-600 group-hover:translate-x-1 transition-all" size={18} />
              </Link>
            ))}
          </div>
        </div>

        {/* Activity Feed */}
        <div className="space-y-3">
          <h2 className="text-xs font-extrabold text-teal-800 tracking-wider uppercase pl-1">Recent Accounts</h2>
          <div className="glass-card overflow-hidden">
            <div className="p-3.5 border-b border-teal-100 flex items-center justify-between bg-gradient-to-r from-teal-50/90 to-blue-50/90">
              <span className="text-xs font-extrabold tracking-wider uppercase text-teal-900">New Sign-ups</span>
              <Zap size={15} className="text-teal-600" />
            </div>
            <div className="p-3 space-y-2">
              {recentUsers.map((u, i) => (
                <div key={i} className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-teal-50/60 transition-colors">
                  <div className="w-9 h-9 rounded-lg brand-gradient-surface bg-gradient-to-br from-[#0d9488] to-[#1e3a8a] flex items-center justify-center font-bold text-white text-xs shadow-2xs">
                    {u.email[0].toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold truncate text-slate-900">{u.email}</div>
                    <div className="text-[11px] font-semibold text-teal-700 uppercase mt-0.5">{u.role}</div>
                  </div>
                  <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
