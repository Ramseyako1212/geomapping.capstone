'use client';

import { useEffect, useState } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  CheckCircle, 
  XCircle, 
  Sparkles,
  ChevronRight,
  Clock,
  User,
  Calendar,
  Users,
  UserCog,
  Settings,
  Star,
  ThumbsUp,
  ThumbsDown,
  Zap,
  Activity,
  ShieldCheck,
  Loader2,
  CalendarClock,
  MessageSquare
} from "lucide-react";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area
} from "recharts";
import { useAuth } from '@/app/contexts/AuthContext';
import Link from 'next/link';
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

function buildWeeklyChart(activity: number[] = []) {
  const rows: { day: string; washes: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    rows.push({
      day: d.toLocaleDateString('en-US', { weekday: 'short' }),
      washes: Number(activity[i] ?? 0),
    });
  }
  return rows;
}

interface StatCardProps {
  icon: React.ReactNode;
  title: string;
  value: string | number;
  trend?: string;
  trendUp?: boolean;
  subtitle?: string;
  colorClass?: string;
  onClick?: () => void;
}

function StatCard({ icon, title, value, trend, trendUp, subtitle, colorClass = "text-teal-400", onClick }: StatCardProps) {
  return (
    <div 
      className={`glass-card p-6 hover:bg-white/5 transition-all group cursor-pointer ${onClick ? 'active:scale-95' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-start justify-between mb-6">
        <div className={`w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform ${colorClass}`}>
          {icon}
        </div>
        {trend && (
          <div className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-tighter flex items-center gap-1 ${trendUp ? 'bg-teal-500/20 text-teal-400' : 'bg-red-500/20 text-red-400'}`}>
            {trendUp ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
            {trend}
          </div>
        )}
      </div>
      <div className="text-3xl font-black tracking-tighter mb-1">{value}</div>
      <div className="text-[10px] font-black text-white/40 tracking-[0.2em] uppercase">{title}</div>
      {subtitle && <div className={`text-[9px] font-bold uppercase mt-1 ${colorClass.replace('text-', 'text-opacity-60 ')}`}>{subtitle}</div>}
    </div>
  );
}

export default function DashboardPage() {
  const { token } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;

    const fetchStats = async () => {
      try {
        const res = await fetch(`${API_URL}/owner/shop/dashboard-stats`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Failed to fetch stats');
        const data = await res.json();
        setStats(data);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
    const interval = setInterval(fetchStats, 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, [token]);

  const weeklyChartData = buildWeeklyChart(stats?.weekly_activity);

  if (loading) {
    return (
      <div className="h-[60vh] flex flex-col items-center justify-center space-y-4">
        <Loader2 className="w-12 h-12 text-teal-500 animate-spin" />
        <p className="text-[10px] font-black tracking-[0.4em] uppercase text-white/40">Synchronizing Matrix...</p>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-10 animate-in">
      {/* Strategic Header */}
      <div className="flex items-end justify-between border-b border-white/5 pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Zap size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Fleet Status: Synchronized</span>
          </div>
          <h1 className="text-5xl font-black italic tracking-tighter uppercase leading-none">Fleet Hub</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Live Regional Operations Matrix</p>
        </div>
        <div className="glass-card px-6 py-3 flex items-center gap-4 border-white/5">
          <Calendar size={16} className="text-teal-400" />
          <span className="text-[10px] font-black tracking-widest uppercase">
            {new Date().toLocaleDateString('en-PH', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()}
          </span>
        </div>
      </div>

      {/* Primary Stats Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          icon={<CalendarClock size={24} />}
          title="PENDING REQUESTS"
          value={stats?.pending_bookings_count || 0}
          colorClass="text-red-500"
          subtitle="Awaiting Confirmation"
        />
        <StatCard
          icon={<TrendingUp size={24} />}
          title="REVENUE (30D)"
          value={`\u20b1${(stats?.revenue_30d || 0).toLocaleString()}`}
          trend="+5%"
          trendUp={true}
          subtitle="Monthly Yield"
        />
        <StatCard
          icon={<Users size={24} />}
          title="LOYALTY"
          value={stats?.points_tracking?.granted_30d || 0}
          subtitle="Points Distributed"
        />
        <StatCard
          icon={<Sparkles size={24} />}
          title="REDEEMED"
          value={stats?.points_tracking?.redeemed_30d || 0}
          subtitle="Customer Savings"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Performance Graph */}
        <div className="lg:col-span-2 space-y-6">
          <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Operational Analytics</h2>
          <div className="glass-card p-8">
            <div className="flex items-center justify-between mb-8">
              <div className="text-lg font-black italic tracking-tight uppercase">Weekly Output</div>
              <div className="flex gap-4">
                <div className="flex items-center gap-2 text-[9px] font-black uppercase text-teal-400">
                  <div className="w-2 h-2 rounded-full bg-teal-400" />
                  Completed
                </div>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={weeklyChartData}>
                <defs>
                  <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <XAxis 
                  dataKey="day" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{fill: 'rgba(255,255,255,0.3)', fontSize: 10, fontWeight: 800}} 
                />
                <Tooltip 
                  contentStyle={{backgroundColor: '#1E293B', border: 'none', borderRadius: '16px', color: 'white'}}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Area 
                  type="monotone" 
                  dataKey="washes" 
                  name="Completed washes"
                  stroke="#0D9488" 
                  strokeWidth={4} 
                  fillOpacity={1} 
                  fill="url(#colorValue)" 
                />
              </AreaChart>
            </ResponsiveContainer>
            <p className="text-[10px] text-white/30 font-bold uppercase tracking-widest mt-2 pl-1">
              Last 7 days · completed services per day
            </p>
          </div>
        </div>

        {/* Quick Actions Panel */}
        <div className="space-y-6">
          <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Strategic Control</h2>
          <div className="grid grid-cols-1 gap-4">
            {[
              { label: "MANAGE QUEUE", icon: Users, color: "bg-teal-500", desc: "Live service flow", path: "/owner-dashboard/operations" },
              { label: "STAFF HUB", icon: UserCog, color: "bg-blue-600", desc: "Productivity matrix", path: "/owner-dashboard/workforce" },
              { label: "CUSTOMER FEEDBACK", icon: MessageSquare, color: "bg-pink-600", desc: "Sentiment & themes", path: "/owner-dashboard/feedback" },
              { label: "NODE CONFIG", icon: Settings, color: "bg-teal-900", desc: "Shop parameters", path: "/owner-dashboard/shop-profile" },
            ].map((action, i) => (
              <Link 
                key={i} 
                href={action.path}
                className="glass-card p-5 flex items-center gap-6 hover:bg-white/10 transition-all group text-left w-full"
              >
                <div className={`w-14 h-14 rounded-2xl ${action.color} flex items-center justify-center shadow-lg group-hover:rotate-6 transition-transform`}>
                  <action.icon size={24} className="text-white" />
                </div>
                <div className="flex-1">
                  <div className="font-black text-sm tracking-tight uppercase italic">{action.label}</div>
                  <div className="text-[9px] text-white/30 font-bold uppercase tracking-widest">{action.desc}</div>
                </div>
                <ChevronRight size={16} className="text-white/20 group-hover:translate-x-2 transition-transform" />
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Productivity Matrix */}
      <div className="space-y-6">
        <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Productivity Matrix</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {stats?.productivity_summary?.slice(0, 3).map((staff: any, i: number) => (
            <div key={i} className="glass-card p-6 flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-xl font-black italic text-teal-400">
                {staff.staff_name[0]}
              </div>
              <div>
                <div className="font-bold text-slate-100">{staff.staff_name}</div>
                <div className="text-[10px] text-teal-500 font-black uppercase tracking-widest">{staff.completed_tasks} Tasks Completed</div>
              </div>
            </div>
          ))}
          {(!stats?.productivity_summary || stats.productivity_summary.length === 0) && (
            <div className="col-span-3 glass-card p-8 text-center text-white/20 font-bold uppercase tracking-widest text-[10px]">
              No Task Data Available
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
