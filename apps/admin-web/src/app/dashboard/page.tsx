"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { 
  Activity, MapPin, Users, Server, Zap, Megaphone, 
  ShieldCheck, Map, LogOut, Loader2, AlertCircle, ChevronRight
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export default function DashboardOverview() {
  const { token, user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [recentUsers, setRecentUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const response = await fetch(`${API_URL}/admin/dashboard-stats`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        const data = await response.json();
        if (data.success) {
          setStats(data.stats);
          setRecentUsers(data.recent_users);
        } else {
          setError("Data synchronization failed.");
        }
      } catch (err) {
        setError("Network cluster unreachable.");
      } finally {
        setIsLoading(false);
      }
    };

    if (token) fetchStats();
  }, [token, API_URL]);

  const dashboardStats = [
    {
      icon: MapPin,
      value: stats?.active_shops || "0",
      title: "ACTIVE NODES",
      subtitle: "Verified Network Points",
      color: "text-teal-400"
    },
    {
      icon: Users,
      value: stats?.total_users || "0",
      title: "PLATFORM ACCOUNTS",
      subtitle: "Authenticated Profiles",
      color: "text-white"
    },
    {
      icon: ShieldCheck,
      value: stats?.pending_approvals || "0",
      title: "QUEUE REQUESTS",
      subtitle: "Pending Authorization",
      color: "text-teal-500"
    },
    {
      icon: Server,
      value: stats?.core_load || "2.4%",
      title: "SYSTEM LOAD",
      subtitle: "Compute Utilization",
      color: "text-white/60"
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
    <div className="p-10 space-y-12">
      {/* Header Section */}
      <div className="flex items-end justify-between border-b border-white/5 pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Activity size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">System Status: Operational</span>
          </div>
          <h1 className="text-5xl font-black italic tracking-tighter uppercase leading-none">Command Center</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Negros Regional Fleet Control Nexus</p>
        </div>
      </div>

      {error && (
        <div className="glass-card bg-red-500/10 border-red-500/20 p-6 flex items-center gap-4 text-red-400">
          <AlertCircle size={24} />
          <div className="text-sm font-bold uppercase tracking-widest">{error}</div>
        </div>
      )}

      {/* Stats Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {dashboardStats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div key={index} className="glass-card p-8 group hover:bg-white/5 transition-all duration-500">
              <div className="flex items-start justify-between mb-12">
                <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-500">
                  <Icon className={`w-6 h-6 ${stat.color}`} />
                </div>
                <div className="text-[9px] font-black text-teal-400 tracking-widest uppercase py-1 px-3 bg-teal-500/10 rounded-full border border-teal-500/20">
                  LIVE
                </div>
              </div>
              <div>
                <div className="text-5xl font-black tracking-tighter mb-2 leading-none group-hover:translate-x-1 transition-transform">
                  {stat.value}
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-black text-white/40 tracking-[0.2em] uppercase">{stat.title}</div>
                  <div className="text-[10px] font-bold text-white/20 tracking-wide uppercase">{stat.subtitle}</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Control Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Strategic Shortcuts */}
        <div className="lg:col-span-2 space-y-6">
          <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Strategic Control</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {[
              { href: "/dashboard/approvals", icon: ShieldCheck, label: "Authorize Nodes", desc: "Review shop registries", color: "bg-teal-500" },
              { href: "/dashboard/network", icon: MapPin, label: "Global Network", desc: "Live distribution map", color: "bg-blue-600" },
              { href: "/dashboard/map-layers", icon: Map, label: "Layer Config", desc: "Manage Pisonet layers", color: "bg-teal-700" },
              { href: "/dashboard/announcements", icon: Megaphone, label: "Broadcaster", desc: "System-wide notices", color: "bg-slate-700" },
            ].map((link, idx) => (
              <Link key={idx} href={link.href} className="glass-card p-6 flex items-center gap-6 hover:bg-white/10 transition-all group">
                <div className={`w-16 h-16 rounded-[20px] ${link.color} flex items-center justify-center shadow-lg group-hover:rotate-6 transition-all`}>
                  <link.icon className="w-8 h-8 text-white" />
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
        <div className="space-y-6">
          <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Network Feed</h2>
          <div className="glass-card overflow-hidden">
            <div className="p-6 border-b border-white/5 flex items-center justify-between bg-white/5">
              <span className="text-[10px] font-black tracking-widest uppercase">Recent Deployments</span>
              <Zap size={14} className="text-teal-400" />
            </div>
            <div className="p-4 space-y-3">
              {recentUsers.map((u, i) => (
                <div key={i} className="flex items-center gap-4 p-4 rounded-2xl hover:bg-white/5 transition-colors group">
                  <div className="w-10 h-10 rounded-xl bg-teal-500/10 flex items-center justify-center font-black text-teal-400 text-sm group-hover:bg-teal-500 group-hover:text-white transition-all">
                    {u.email[0].toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-black truncate text-white/80 tracking-tight">{u.email}</div>
                    <div className="text-[9px] text-white/30 font-bold uppercase tracking-widest">{u.role} NODE AUTHORIZED</div>
                  </div>
                  <div className="text-[9px] font-black text-teal-400 opacity-0 group-hover:opacity-100 transition-opacity">OK</div>
                </div>
              ))}
              {recentUsers.length === 0 && (
                <div className="p-12 text-center text-[10px] font-black text-white/10 uppercase tracking-widest">No activity recorded</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
