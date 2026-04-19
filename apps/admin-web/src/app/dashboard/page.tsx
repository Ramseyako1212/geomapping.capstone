"use client";

import { Activity, MapPin, Users, Server, Zap } from "lucide-react";

export default function DashboardOverview() {
  const stats = [
    {
      icon: MapPin,
      value: "1",
      title: "ACTIVE NODES",
      subtitle: "NETWORK POINTS",
    },
    {
      icon: Users,
      value: "0",
      title: "TOTAL ACCOUNTS",
      subtitle: "VERIFIED PROFILES",
    },
    {
      icon: Activity,
      value: "0",
      title: "LIVE FLOW",
      subtitle: "ACTIVE SESSIONS",
    },
    {
      icon: Server,
      value: "2.4%",
      title: "CORE LOAD",
      subtitle: "COMPUTE USAGE",
    },
  ];

  const recentActivity = [
    { node: "SASE CARWASH", status: "offline", time: "2 mins ago", location: "Bacolod" },
    { node: "CLEAN HUB TALISAY", status: "online", time: "5 mins ago", location: "Talisay" },
    { node: "WASH PRO SILAY", status: "online", time: "12 mins ago", location: "Silay" },
    { node: "AUTO WASH VICTORIAS", status: "maintenance", time: "1 hour ago", location: "Victorias" },
  ];

  return (
    <div className="p-8 h-full overflow-y-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold italic mb-2">OVERVIEW DASHBOARD</h1>
        <p className="text-gray-500 tracking-wide font-medium text-xs">NEGROS REGIONAL FLEET CONTROL</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        {stats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div key={index} className="bg-white rounded-[32px] p-7 border border-gray-100 shadow-sm flex flex-col h-full hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-12">
                <div className="w-12 h-12 rounded-2xl bg-slate-50/80 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <div className="px-4 py-1.5 rounded-full bg-slate-50/80 text-[10px] font-bold text-slate-400 tracking-widest uppercase">
                  LIVE
                </div>
              </div>
              <div className="mt-auto">
                <div className="text-[44px] leading-none font-black text-slate-900 mb-4 tracking-tight">
                  {stat.value}
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="text-xs font-bold text-slate-400 tracking-widest uppercase">{stat.title}</div>
                  <div className="text-[11px] font-bold text-slate-300 tracking-widest uppercase">{stat.subtitle}</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-[24px] p-8 border border-gray-100 shadow-sm relative overflow-hidden">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Recent Activity</h2>
            <p className="text-xs text-gray-500 mt-1 uppercase tracking-wider font-semibold">Latest network interactions</p>
          </div>
          <Zap className="w-5 h-5 text-blue-500" />
        </div>
        
        <div className="space-y-4">
          {recentActivity.map((activity, index) => (
            <div key={index} className="flex items-center justify-between p-5 bg-gray-50/50 hover:bg-gray-50 rounded-2xl border border-gray-100/50 transition-all cursor-default group">
              <div className="flex items-center gap-5">
                <div className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow-sm shadow-black/5 ${
                  activity.status === "online" ? "bg-green-500" :
                  activity.status === "offline" ? "bg-red-500" :
                  "bg-amber-500"
                } group-hover:scale-110 transition-transform`} />
                <div>
                  <div className="font-bold text-gray-900 leading-none mb-1">{activity.node}</div>
                  <div className="text-xs text-gray-400 font-medium">{activity.location}</div>
                </div>
              </div>
              <div className="text-right">
                <div className={`text-[10px] font-black uppercase tracking-widest transition-colors mb-1 ${
                  activity.status === "online" ? "text-green-600" :
                  activity.status === "offline" ? "text-red-600" :
                  "text-amber-600"
                }`}>{activity.status}</div>
                <div className="text-[11px] text-gray-400 font-bold">{activity.time}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
              <div key={index} className="flex items-center justify-between p-6 bg-slate-50 rounded-3xl border border-transparent hover:border-slate-200 transition-all group cursor-default">
                <div className="flex items-center gap-6">
                  <div className={`w-4 h-4 rounded-full ${
                    activity.status === "online" ? "bg-teal-400 shadow-[0_0_12px_rgba(45,212,191,0.5)]" :
                    activity.status === "offline" ? "bg-rose-400 shadow-[0_0_12px_rgba(251,113,133,0.5)]" :
                    "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.5)]"
                  }`} />
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-black text-slate-900 tracking-tight">{activity.node}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-200/50 text-[9px] font-black text-slate-500 uppercase tracking-widest">{activity.type}</span>
                    </div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">{activity.location}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className={`text-xs font-black uppercase tracking-widest mb-1 ${
                    activity.status === "online" ? "text-teal-600" :
                    activity.status === "offline" ? "text-rose-600" :
                    "text-amber-600"
                  }`}>
                    {activity.status}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest italic">{activity.time}</div>    
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* System Health Card */}
        <div className="bg-slate-900 rounded-[40px] p-10 text-white shadow-2xl flex flex-col border border-slate-800">
          <div className="flex items-center justify-between mb-16">
            <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6 text-white" />
            </div>
            <div className="px-4 py-2 rounded-full bg-white/10 text-[10px] font-black tracking-widest uppercase border border-white/5">
              SECURE
            </div>
          </div>
          
          <h2 className="text-2xl font-black italic tracking-tighter mb-4 leading-none uppercase">CORE HEALTH</h2>
          <p className="text-xs text-slate-400 font-bold tracking-wide mb-12 uppercase leading-relaxed">
            Global system integrity is optimal. No critical breeches detected in regional nodes.
          </p>

          <div className="space-y-8 mt-auto">
            <div className="space-y-3">
              <div className="flex justify-between text-[11px] font-black tracking-widest uppercase">
                <span className="text-slate-400">DATABASE UPTIME</span>
                <span className="text-teal-400">99.9%</span>
              </div>
              <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                <div className="h-full bg-teal-400 w-[99.9%] rounded-full shadow-[0_0_8px_rgba(45,212,191,0.5)]" />
              </div>
            </div>
            
            <div className="space-y-3">
              <div className="flex justify-between text-[11px] font-black tracking-widest uppercase">
                <span className="text-slate-400">API LATENCY</span>
                <span className="text-blue-400">42MS</span>
              </div>
              <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                <div className="h-full bg-blue-400 w-[70%] rounded-full shadow-[0_0_8px_rgba(96,165,250,0.5)]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
