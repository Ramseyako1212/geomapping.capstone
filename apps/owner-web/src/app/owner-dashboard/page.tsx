'use client';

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
  ShieldCheck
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

const weeklyData = [
  { day: "Mon", value: 8 },
  { day: "Tue", value: 15 },
  { day: "Wed", value: 12 },
  { day: "Thu", value: 18 },
  { day: "Fri", value: 25 },
  { day: "Sat", value: 30 },
  { day: "Sun", value: 22 },
];

interface StatCardProps {
  icon: React.ReactNode;
  title: string;
  value: string | number;
  trend?: string;
  trendUp?: boolean;
  subtitle?: string;
}

function StatCard({ icon, title, value, trend, trendUp, subtitle }: StatCardProps) {
  return (
    <div className="glass-card p-6 hover:bg-white/5 transition-all group">
      <div className="flex items-start justify-between mb-6">
        <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform text-teal-400">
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
      {subtitle && <div className="text-[9px] text-teal-500/60 font-bold uppercase mt-1">{subtitle}</div>}
    </div>
  );
}

export default function DashboardPage() {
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
          <span className="text-[10px] font-black tracking-widest uppercase">26 APR 2026</span>
        </div>
      </div>

      {/* Primary Stats Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          icon={<Clock size={24} />}
          title="ACTIVE QUEUE"
          value="08"
          trend="+12%"
          trendUp={true}
          subtitle="Real-time loading"
        />
        <StatCard
          icon={<CheckCircle size={24} />}
          title="COMPLETED"
          value="24"
          trend="+5%"
          trendUp={true}
          subtitle="Services finalized"
        />
        <StatCard
          icon={<XCircle size={24} />}
          title="NO-SHOWS"
          value="02"
          trend="-30%"
          trendUp={false}
          subtitle="Missed window"
        />
        <StatCard
          icon={<Sparkles size={24} />}
          title="REWARDS"
          value="1.2K"
          subtitle="Points distributed"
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
              <AreaChart data={weeklyData}>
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
                <Area 
                  type="monotone" 
                  dataKey="value" 
                  stroke="#0D9488" 
                  strokeWidth={4} 
                  fillOpacity={1} 
                  fill="url(#colorValue)" 
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Quick Actions Panel */}
        <div className="space-y-6">
          <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Strategic Control</h2>
          <div className="grid grid-cols-1 gap-4">
            {[
              { label: "MANAGE QUEUE", icon: Users, color: "bg-teal-500", desc: "Live service flow" },
              { label: "STAFF HUB", icon: UserCog, color: "bg-blue-600", desc: "Productivity matrix" },
              { label: "FLEET REPORTS", icon: TrendingUp, color: "bg-slate-700", desc: "Download data logs" },
              { label: "NODE CONFIG", icon: Settings, color: "bg-teal-900", desc: "Shop parameters" },
            ].map((action, i) => (
              <button key={i} className="glass-card p-5 flex items-center gap-6 hover:bg-white/10 transition-all group text-left">
                <div className={`w-14 h-14 rounded-2xl ${action.color} flex items-center justify-center shadow-lg group-hover:rotate-6 transition-transform`}>
                  <action.icon size={24} className="text-white" />
                </div>
                <div className="flex-1">
                  <div className="font-black text-sm tracking-tight uppercase italic">{action.label}</div>
                  <div className="text-[9px] text-white/30 font-bold uppercase tracking-widest">{action.desc}</div>
                </div>
                <ChevronRight size={16} className="text-white/20 group-hover:translate-x-2 transition-transform" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Consumer Sentiment Hub */}
      <div className="space-y-6">
        <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Consumer Sentiment Hub</h2>
        <div className="glass-card p-10">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-12">
            <div className="space-y-4">
              <div className="text-6xl font-black tracking-tighter">4.8</div>
              <div className="flex gap-1">
                {[...Array(5)].map((_, i) => <Star key={i} size={16} className="fill-teal-400 text-teal-400" />)}
              </div>
              <div className="text-[10px] font-black text-white/30 tracking-widest uppercase">BASED ON 127 NODES</div>
            </div>
            
            <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                { label: "POSITIVE", value: "75%", icon: ThumbsUp, color: "bg-teal-500" },
                { label: "NEUTRAL", value: "17%", icon: Activity, color: "bg-white/10" },
                { label: "NEGATIVE", value: "08%", icon: ThumbsDown, color: "bg-red-500/20" },
              ].map((sentiment, i) => (
                <div key={i} className="p-6 rounded-3xl bg-white/5 border border-white/5 flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-black">{sentiment.value}</div>
                    <div className="text-[9px] font-black text-white/30 tracking-widest uppercase">{sentiment.label}</div>
                  </div>
                  <sentiment.icon size={24} className={i === 0 ? "text-teal-400" : i === 2 ? "text-red-400" : "text-white/20"} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
