"use client";

import Link from "next/link";
import { Activity, MapPin, Users, Server, Zap, Megaphone, Settings, Droplets, Coins, MessageSquare, Map } from "lucide-react";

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

      {/* Quick Navigation Links */}
      <div className="mb-10">
        <h2 className="text-lg font-bold text-gray-900 mb-4">Quick Links</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link href="/dashboard/network" className="bg-white rounded-[20px] p-5 border border-gray-100 shadow-sm hover:shadow-md hover:border-blue-200 transition-all group">
            <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center mb-3 group-hover:bg-blue-200 transition-colors">
              <MapPin className="w-5 h-5 text-blue-600" />
            </div>
            <div className="font-semibold text-gray-900 text-sm">Network</div>
            <div className="text-xs text-gray-500 mt-1">Node distribution</div>
          </Link>

          <Link href="/dashboard/announcements" className="bg-white rounded-[20px] p-5 border border-gray-100 shadow-sm hover:shadow-md hover:border-purple-200 transition-all group">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center mb-3 group-hover:bg-purple-200 transition-colors">
              <Megaphone className="w-5 h-5 text-purple-600" />
            </div>
            <div className="font-semibold text-gray-900 text-sm">Announcements</div>
            <div className="text-xs text-gray-500 mt-1">Send messages</div>
          </Link>

          <Link href="/dashboard/approvals" className="bg-white rounded-[20px] p-5 border border-gray-100 shadow-sm hover:shadow-md hover:border-green-200 transition-all group">
            <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center mb-3 group-hover:bg-green-200 transition-colors">
              <Users className="w-5 h-5 text-green-600" />
            </div>
            <div className="font-semibold text-gray-900 text-sm">Approvals</div>
            <div className="text-xs text-gray-500 mt-1">Review requests</div>
          </Link>

          <Link href="/dashboard/map-layers" className="bg-white rounded-[20px] p-5 border border-gray-100 shadow-sm hover:shadow-md hover:border-orange-200 transition-all group">
            <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center mb-3 group-hover:bg-orange-200 transition-colors">
              <Map className="w-5 h-5 text-orange-600" />
            </div>
            <div className="font-semibold text-gray-900 text-sm">Map Layers</div>
            <div className="text-xs text-gray-500 mt-1">Map configuration</div>
          </Link>
        </div>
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
