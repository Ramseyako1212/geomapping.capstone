"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, Save, Loader2, AlertTriangle, Terminal, Info, Zap, LayoutGrid } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export default function MaintenancePage() {
  const { token } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState({ enabled: false, message: "" });
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

  useEffect(() => {
    fetchStatus();
  }, [token]);

  const fetchStatus = async () => {
    if (!token) return;
    try {
      console.log("Fetching maintenance status...");
      const res = await fetch(`${API_URL}/admin/maintenance`, {
        headers: { 'Authorization': `Bearer ${token}`, 'Cache-Control': 'no-cache' }
      });
      const data = await res.json();
      if (data.success) {
        console.log("Current status:", data.status);
        setStatus(data.status);
      }
    } catch (err) {
      console.error("Fetch error:", err);
      setError("Failed to synchronize with system command center.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSuccess(false);
    
    // Explicitly confirm the payload
    const payload = {
      enabled: status.enabled,
      message: status.message || "Scheduled Maintenance"
    };

    console.log("Committing changes:", payload);

    try {
      const res = await fetch(`${API_URL}/admin/maintenance`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      
      const data = await res.json();
      if (data.success) {
        setSuccess(true);
        // FORCE a re-fetch to confirm it saved
        await fetchStatus();
        setTimeout(() => setSuccess(false), 3000);
      } else {
        setError(data.error || "Command rejected by server");
      }
    } catch (err) {
      console.error("Save error:", err);
      setError("Protocol interruption: Server unreachable.");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-24 flex flex-col items-center justify-center gap-6">
        <Loader2 className="w-12 h-12 animate-spin text-teal-500" />
        <span className="text-[10px] font-black tracking-[0.3em] uppercase opacity-40">Accessing Core Settings...</span>
      </div>
    );
  }

  return (
    <div className="p-10 space-y-12 max-w-4xl animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex items-end justify-between border-b border-white/5 pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-red-500">
            <ShieldAlert size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Critical System Override</span>
          </div>
          <h1 className="text-5xl font-black italic tracking-tighter uppercase leading-none">Maintenance Mode</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Global Network Shutdown Protocol</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Status Card */}
        <div className="md:col-span-1">
           <div className={`glass-card p-8 border-2 transition-all duration-500 ${status.enabled ? 'border-red-500/50 bg-red-500/5' : 'border-teal-500/20 bg-teal-500/5'}`}>
              <div className="flex flex-col items-center text-center space-y-6">
                 <div className={`w-20 h-20 rounded-full flex items-center justify-center shadow-2xl transition-all duration-500 ${status.enabled ? 'bg-red-500 shadow-red-500/40 rotate-12' : 'bg-teal-500 shadow-teal-500/40'}`}>
                    <ShieldAlert size={40} className="text-white" />
                 </div>
                 <div>
                    <div className="text-[10px] font-black text-white/30 uppercase tracking-widest mb-1">Status</div>
                    <div className={`text-2xl font-black italic uppercase ${status.enabled ? 'text-red-500' : 'text-teal-500'}`}>
                       {status.enabled ? 'Active' : 'Offline'}
                    </div>
                 </div>
                 <button 
                    onClick={() => setStatus(prev => ({ ...prev, enabled: !prev.enabled }))}
                    className={`w-full py-4 rounded-xl font-black uppercase tracking-widest text-[11px] transition-all active:scale-95 ${status.enabled ? 'bg-white text-red-600 hover:bg-white/90' : 'bg-white/10 text-white hover:bg-white/20'}`}
                 >
                    {status.enabled ? 'Disable Maintenance' : 'Enable Maintenance'}
                 </button>
              </div>
           </div>
        </div>

        {/* Configuration Card */}
        <div className="md:col-span-2 space-y-6">
           <div className="glass-card p-8 space-y-8">
              <div className="flex items-center gap-3">
                 <Terminal size={18} className="text-teal-400" />
                 <span className="text-[11px] font-black uppercase tracking-[0.2em]">Broadcast Message</span>
              </div>

              <div className="space-y-4">
                 <div className="space-y-3">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest pl-2">System Status Presets</label>
                    <div className="grid grid-cols-2 gap-3">
                       {[
                          { icon: Zap, label: "Optimization", text: "Server Optimization in progress. We'll be back shortly!" },
                          { icon: ShieldAlert, label: "Security", text: "Emergency Security Patching. Thank you for your patience." },
                          { icon: LayoutGrid, label: "Migration", text: "Database Migration. The system will be offline for approximately 1 hour." },
                          { icon: Loader2, label: "Bug Fix", text: "Critical Bug Fix in progress. Restoring services immediately." }
                       ].map((preset, idx) => (
                          <button
                             key={idx}
                             type="button"
                             onClick={() => setStatus(prev => ({ ...prev, message: preset.text }))}
                             className="flex items-center gap-3 p-4 bg-white/5 border border-white/5 rounded-xl hover:bg-white/10 hover:border-teal-500/30 transition-all text-left group"
                          >
                             <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center border border-teal-500/20 group-hover:bg-teal-500/20">
                                <preset.icon size={14} className="text-teal-400" />
                             </div>
                             <span className="text-[10px] font-black uppercase tracking-widest text-white/60 group-hover:text-white transition-colors">{preset.label}</span>
                          </button>
                       ))}
                    </div>
                 </div>

                 <textarea 
                    value={status.message}
                    onChange={(e) => setStatus(prev => ({ ...prev, message: e.target.value }))}
                    placeholder="Enter maintenance notification message..."
                    className="w-full h-48 bg-black/40 border border-white/10 rounded-2xl p-6 text-sm font-bold text-white/80 focus:outline-none focus:border-teal-500/50 transition-colors resize-none leading-relaxed"
                 />
                 <div className="flex items-start gap-3 p-4 bg-white/5 rounded-xl border border-white/5">
                    <Info size={16} className="text-teal-400 shrink-0 mt-0.5" />
                    <p className="text-[10px] font-medium text-white/40 leading-relaxed uppercase tracking-wider">
                       This message will be displayed to all users on the mobile application and website when they attempt to access system services.
                    </p>
                 </div>
              </div>

              <div className="flex items-center justify-between pt-4">
                 {error && (
                    <div className="flex items-center gap-2 text-red-500 animate-in slide-in-from-left">
                       <AlertTriangle size={14} />
                       <span className="text-[10px] font-black uppercase tracking-widest">{error}</span>
                    </div>
                 )}
                 {success && (
                    <div className="flex items-center gap-2 text-teal-400 animate-in slide-in-from-left">
                       <Save size={14} />
                       <span className="text-[10px] font-black uppercase tracking-widest">Protocol Updated</span>
                    </div>
                 )}
                 <div className="flex-1" />
                 <button 
                    disabled={isSaving}
                    onClick={handleSave}
                    className="flex items-center gap-3 px-8 py-4 bg-teal-500 text-white rounded-xl font-black uppercase tracking-widest text-[11px] hover:bg-teal-400 transition-all active:scale-95 shadow-xl shadow-teal-500/20 disabled:opacity-50"
                 >
                    {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    Commit Changes
                 </button>
              </div>
           </div>

           {/* Warning Note */}
           <div className="p-6 border border-red-500/20 bg-red-500/5 rounded-2xl space-y-2">
              <div className="text-[10px] font-black text-red-400 uppercase tracking-widest">Warning</div>
              <p className="text-[11px] text-red-400/60 font-bold uppercase tracking-wider leading-relaxed">
                 Enabling maintenance mode will terminate all active customer sessions and block new bookings immediately. Use only during scheduled downtime or emergency updates.
              </p>
           </div>
        </div>
      </div>
    </div>
  );
}
