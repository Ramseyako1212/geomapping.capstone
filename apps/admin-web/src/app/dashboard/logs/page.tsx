"use client";

import React, { useEffect, useState } from "react";
import { 
  History, 
  Search, 
  Filter, 
  ChevronDown, 
  ChevronUp, 
  ShieldCheck, 
  ShieldAlert, 
  Info,
  Clock,
  User as UserIcon,
  Activity
} from "lucide-react";

interface AuditLog {
  log_id: string;
  action_type: string;
  actor_id: string;
  actor_role: string;
  target_id?: string;
  target_type?: string;
  details: any;
  severity: 'info' | 'warning' | 'critical';
  created_at: string;
}

export default function SystemLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    fetchLogs();
  }, []);

  const fetchLogs = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/logs`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      const data = await response.json();
      if (data.success) {
        setLogs(data.data);
      }
    } catch (error) {
      console.error("Failed to fetch logs:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'text-red-400 bg-red-500/10 border-red-500/20';
      case 'warning': return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
      default: return 'text-teal-400 bg-teal-500/10 border-teal-500/20';
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'critical': return <ShieldAlert className="w-4 h-4" />;
      case 'warning': return <Activity className="w-4 h-4" />;
      default: return <ShieldCheck className="w-4 h-4" />;
    }
  };

  const filteredLogs = logs.filter(log => {
    const matchesSearch = log.action_type.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          log.actor_id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = filterType === "all" || log.severity === filterType;
    return matchesSearch && matchesFilter;
  });

  return (
    <div className="p-10 space-y-8 animate-in fade-in duration-700">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-12 h-12 bg-teal-500 rounded-2xl flex items-center justify-center shadow-lg shadow-teal-500/20">
              <History className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-4xl font-black tracking-tight italic">SYSTEM AUDIT</h1>
          </div>
          <p className="text-white/40 text-sm font-medium tracking-wide">
            MONITORING GLOBAL EVENT STREAM & ADMINISTRATIVE ACTIONS
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 group-focus-within:text-teal-500 transition-colors" />
            <input 
              type="text" 
              placeholder="Filter actions..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-white/5 border border-white/10 rounded-2xl pl-12 pr-6 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 w-64 transition-all"
            />
          </div>
          <select 
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all appearance-none cursor-pointer text-white [&>option]:bg-[#0F172A] [&>option]:text-white"
          >
            <option value="all">All Severities</option>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
          </select>
        </div>
      </div>

      {/* Logs Table Area */}
      <div className="glass-card rounded-[32px] overflow-hidden border border-white/10">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 border-b border-white/5">
                <th className="px-8 py-5 text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Timestamp</th>
                <th className="px-8 py-5 text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Action Type</th>
                <th className="px-8 py-5 text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Actor</th>
                <th className="px-8 py-5 text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Severity</th>
                <th className="px-8 py-5 text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-8 py-20 text-center">
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-10 h-10 border-4 border-teal-500/30 border-t-teal-500 rounded-full animate-spin" />
                      <span className="text-white/40 font-bold tracking-widest text-xs uppercase">Synchronizing Logs...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-8 py-20 text-center">
                    <div className="flex flex-col items-center gap-4 opacity-30">
                      <Info className="w-12 h-12" />
                      <span className="text-sm font-bold tracking-widest uppercase">No matching audit logs found</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <React.Fragment key={log.log_id}>
                    <tr 
                      className={`hover:bg-white/5 transition-colors cursor-pointer ${expandedLog === log.log_id ? 'bg-white/5' : ''}`}
                      onClick={() => setExpandedLog(expandedLog === log.log_id ? null : log.log_id)}
                    >
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-3">
                          <Clock className="w-4 h-4 text-white/20" />
                          <span className="text-sm text-white/60 font-medium">
                            {new Date(log.created_at).toLocaleString()}
                          </span>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <span className="text-sm font-bold tracking-tight text-white/90">
                          {log.action_type.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-white/5 rounded-lg flex items-center justify-center">
                            <UserIcon className="w-4 h-4 text-white/40" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-white/80 tracking-tight">
                              {log.actor_id.substring(0, 8)}...
                            </div>
                            <div className="text-[10px] text-teal-500 font-black uppercase tracking-widest">
                              {log.actor_role}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[10px] font-bold uppercase tracking-widest ${getSeverityColor(log.severity)}`}>
                          {getSeverityIcon(log.severity)}
                          {log.severity}
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <button className="p-2 hover:bg-white/10 rounded-lg transition-colors">
                          {expandedLog === log.log_id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </td>
                    </tr>
                    {expandedLog === log.log_id && (
                      <tr>
                        <td colSpan={5} className="px-8 py-0 bg-black/20">
                          <div className="py-8 animate-in slide-in-from-top-4 duration-300">
                            <div className="bg-white/5 rounded-2xl p-6 border border-white/5">
                              <div className="text-[10px] text-white/30 font-black uppercase tracking-widest mb-4">Payload Details</div>
                              <pre className="text-xs text-teal-400/80 font-mono overflow-x-auto leading-relaxed">
                                {JSON.stringify(log.details, null, 2)}
                              </pre>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
