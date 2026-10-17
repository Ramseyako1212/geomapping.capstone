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
      color: "text-teal-400"
    },
    {
      icon: Users,
      value: stats?.total_users || "0",
      title: "PLATFORM ACCOUNTS",
      subtitle: "Signed-up users",
      color: "text-white"
    },
    {
      icon: ShieldCheck,
      value: stats?.pending_approvals || "0",
      title: "QUEUE REQUESTS",
      subtitle: "Waiting for approval",
      color: "text-teal-500",
      href: "/dashboard/approvals?tab=pending&focus=queue",
    },
    {
      icon: ScrollText,
      value: stats?.logs_24h ?? "0",
      title: "ACTIVITY LOGS",
      subtitle: "System logs (24h)",
      color: "text-white/60",
      href: "/dashboard/logs?tab=system",
    },
    {
      icon: CalendarCheck,
      value: stats?.appointments_7d ?? "0",
      title: "BOOKINGS (7D)",
      subtitle: "Appointments this week",
      color: "text-cyan-400",
      href: "/dashboard/logs?tab=bookings",
    },
  ];

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-teal-500/50" />
      </div>
    );
  }

  return (
    <div className="dashboard-page animate-in">
      {/* Header Section */}
      <div className="flex items-end justify-between dashboard-page-header">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Activity size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">All systems looking good</span>
          </div>
          <h1 className="dashboard-title">Dashboard</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Negros Occidental · car wash overview</p>
        </div>
      </div>

      {error && (
        <div className="glass-card bg-red-500/10 border-red-500/20 p-6 flex items-center gap-4 text-red-400">
          <AlertCircle size={24} />
          <div className="text-sm font-bold uppercase tracking-widest">{error}</div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2 dashboard-grid">
        {dashboardStats.map((stat, index) => {
          const Icon = stat.icon;
          const className = "glass-card dashboard-card group hover:bg-white/5 transition-all duration-500";
          const body = (
            <>
              <div className="flex items-start justify-between mb-4">
                <div className="w-11 h-11 rounded-2xl bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-500">
                  <Icon className={`w-5 h-5 ${stat.color}`} />
                </div>
                <div className="text-[9px] font-black text-teal-400 tracking-widest uppercase py-1 px-3 bg-teal-500/10 rounded-full border border-teal-500/20">
                  LIVE
                </div>
              </div>
              <div>
                <div className="dashboard-stat-value mb-2 group-hover:translate-x-1 transition-transform">
                  {stat.value}
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-black text-white/40 tracking-[0.2em] uppercase">{stat.title}</div>
                  <div className="text-[10px] font-bold text-white/20 tracking-wide uppercase">{stat.subtitle}</div>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Quick links</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { href: "/dashboard/approvals?tab=pending&focus=queue", icon: ShieldCheck, label: "Carwash Shops", desc: "Review pending queue", color: "bg-teal-500" },
              { href: "/dashboard/infrastructure", icon: Layers, label: "Add-on Map Layers", desc: "Restrooms & vendo on the map", color: "bg-cyan-600" },
              { href: "/dashboard/network", icon: MapPin, label: "Facilities", desc: "Shops, restrooms & vendo", color: "bg-blue-600" },
              { href: "/dashboard/announcements", icon: Megaphone, label: "Announcements", desc: "App-wide notices", color: "bg-slate-700" },
              { href: "/dashboard/logs", icon: CalendarCheck, label: "Activity Logs", desc: "Bookings & system activity", color: "bg-cyan-700" },
            ].map((link, idx) => (
              <Link key={idx} href={link.href} className="glass-card p-4 flex items-center gap-4 hover:bg-white/10 transition-all group">
                <div className={`w-12 h-12 rounded-[20px] ${link.color} flex items-center justify-center shadow-lg group-hover:rotate-6 transition-all`}>
                  <link.icon className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1">
                  <div className="font-black text-lg tracking-tight group-hover:text-teal-400 transition-colors uppercase italic">{link.label}</div>
                  <div className="text-[10px] text-white/40 font-bold uppercase tracking-widest">{link.desc}</div>
                </div>
                <ChevronRight className="text-white/20 group-hover:translate-x-2 transition-transform" />
              </Link>
            ))}
          </div>
        </div>

        {/* Activity Feed */}
        <div className="space-y-4">
          <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Recent activity</h2>
          <div className="glass-card overflow-hidden">
            <div className="p-4 border-b border-white/5 flex items-center justify-between bg-white/5">
              <span className="text-[10px] font-black tracking-widest uppercase">New accounts</span>
              <Zap size={14} className="text-teal-400" />
            </div>
            <div className="p-4 space-y-3">
              {recentUsers.map((u, i) => (
                <div key={i} className="flex items-center gap-3 p-3 rounded-2xl hover:bg-white/5 transition-colors group">
                  <div className="w-10 h-10 rounded-xl bg-teal-500/10 flex items-center justify-center font-black text-teal-400 text-sm group-hover:bg-teal-500 group-hover:text-white transition-all">
                    {u.email[0].toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-black truncate text-white/80 tracking-tight">{u.email}</div>
                    <div className="text-[9px] text-white/30 font-bold uppercase tracking-widest">{u.role} · joined</div>
                  </div>
                  <div className="text-[9px] font-black text-teal-400 opacity-0 group-hover:opacity-100 transition-opacity">OK</div>
                </div>
              ))}
              {recentUsers.length === 0 && (
                <div className="dashboard-empty text-center text-[10px] font-black text-white/10 uppercase tracking-widest">No activity recorded</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
