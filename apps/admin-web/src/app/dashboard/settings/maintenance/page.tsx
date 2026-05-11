"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldAlert, Save, Loader2, AlertTriangle, Terminal, Info, Zap, LayoutGrid } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

type MaintenanceStatus = { enabled: boolean; message: string };

export default function MaintenancePage() {
  const { token } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<MaintenanceStatus>({ enabled: false, message: "" });
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const fetchStatus = useCallback(async () => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";
    if (!token) {
      setIsLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/admin/maintenance?t=${Date.now()}`, {
        method: "GET",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : `Server error (${res.status})`);
        return;
      }
      if (data.success && data.status && typeof data.status.enabled === "boolean") {
        setStatus({
          enabled: data.status.enabled,
          message: typeof data.status.message === "string" ? data.status.message : "",
        });
      } else {
        setError("Invalid response from maintenance API.");
      }
    } catch (err) {
      console.error("Fetch error:", err);
      setError("Failed to synchronize with system command center.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setIsLoading(true);
    void fetchStatus();
  }, [fetchStatus]);

  /** Persist maintenance. Optional overrides for enable/disable flows. Returns true on success. */
  const handleSave = async (overrides?: { enabled?: boolean; message?: string }): Promise<boolean> => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";
    if (!token) {
      setError("Not authenticated.");
      return false;
    }
    setIsSaving(true);
    setError(null);
    setSuccess(false);

    const targetEnabled =
      typeof overrides?.enabled === "boolean" ? overrides.enabled : status.enabled;
    const targetMessage =
      typeof overrides?.message === "string" ? overrides.message : status.message;

    const payload = {
      enabled: targetEnabled,
      message: (targetMessage || "Scheduled Maintenance").trim(),
    };

    try {
      const res = await fetch(`${apiUrl}/admin/maintenance`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(typeof data.error === "string" ? data.error : "Command rejected by server");
        return false;
      }

      setSuccess(true);
      setStatus({ enabled: targetEnabled, message: targetMessage });
      await fetchStatus();
      setTimeout(() => setSuccess(false), 2500);
      return true;
    } catch (err) {
      console.error("Save error:", err);
      setError("Protocol interruption: Server unreachable.");
      return false;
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
        <div className="lg:col-span-1">
          <div
            className={`glass-card p-6 md:p-8 border-2 transition-all duration-500 ${
              status.enabled ? "border-red-500/50 bg-red-500/5" : "border-teal-500/20 bg-teal-500/5"
            }`}
          >
            <div className="flex flex-col items-center text-center space-y-6">
              <div
                className={`w-16 h-16 md:w-20 md:h-20 rounded-full flex items-center justify-center shadow-2xl transition-all duration-500 ${
                  status.enabled ? "bg-red-500 shadow-red-500/40 rotate-12" : "bg-teal-500 shadow-teal-500/40"
                }`}
              >
                <ShieldAlert size={32} className="text-white md:hidden" />
                <ShieldAlert size={40} className="text-white hidden md:block" />
              </div>
              <div>
                <div className="text-[10px] font-black text-white/30 uppercase tracking-widest mb-1">Status</div>
                <div
                  className={`text-xl md:text-2xl font-black italic uppercase ${
                    status.enabled ? "text-red-500" : "text-teal-500"
                  }`}
                >
                  {status.enabled ? "Active" : "Offline"}
                </div>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  if (!status.enabled) {
                    setShowConfirm(true);
                  } else {
                    void handleSave({ enabled: false });
                  }
                }}
                className={`w-full py-4 rounded-xl font-black uppercase tracking-widest text-[10px] md:text-[11px] transition-all active:scale-95 disabled:opacity-50 ${
                  status.enabled
                    ? "bg-white text-red-600 hover:bg-white/90"
                    : "bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                {status.enabled ? "Disable Maintenance" : "Enable Maintenance"}
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="glass-card p-8 space-y-8">
            <div className="flex items-center gap-3">
              <Terminal size={18} className="text-teal-400" />
              <span className="text-[11px] font-black uppercase tracking-[0.2em]">Broadcast Message</span>
            </div>

            <div className="space-y-4">
              <div className="space-y-3">
                <label className="text-[10px] font-black text-white/30 uppercase tracking-widest pl-2">
                  System Status Presets
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { icon: Zap, label: "Optimization", text: "Server Optimization in progress. We'll be back shortly!" },
                    { icon: ShieldAlert, label: "Security", text: "Emergency Security Patching. Thank you for your patience." },
                    { icon: LayoutGrid, label: "Migration", text: "Database Migration. The system will be offline for approximately 1 hour." },
                    { icon: Loader2, label: "Bug Fix", text: "Critical Bug Fix in progress. Restoring services immediately." },
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setStatus((prev) => ({ ...prev, message: preset.text }))}
                      className="flex items-center gap-3 p-4 bg-white/5 border border-white/5 rounded-xl hover:bg-white/10 hover:border-teal-500/30 transition-all text-left group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center border border-teal-500/20 group-hover:bg-teal-500/20">
                        <preset.icon size={14} className="text-teal-400" />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/60 group-hover:text-white transition-colors">
                        {preset.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                value={status.message}
                onChange={(e) => setStatus((prev) => ({ ...prev, message: e.target.value }))}
                placeholder="Enter maintenance notification message..."
                className="w-full h-48 bg-black/40 border border-white/10 rounded-2xl p-6 text-sm font-bold text-white/80 focus:outline-none focus:border-teal-500/50 transition-colors resize-none leading-relaxed"
              />
              <div className="flex items-start gap-3 p-4 bg-white/5 rounded-xl border border-white/5">
                <Info size={16} className="text-teal-400 shrink-0 mt-0.5" />
                <p className="text-[10px] font-medium text-white/40 leading-relaxed uppercase tracking-wider">
                  This message is shown to customers when maintenance mode is active. Use &quot;Commit Changes&quot; to save
                  the message without toggling maintenance, or confirm enable in the lockout dialog.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
              <div className="flex flex-wrap items-center gap-4 min-h-[28px]">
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
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="flex items-center gap-3 px-8 py-4 bg-teal-500 text-white rounded-xl font-black uppercase tracking-widest text-[11px] hover:bg-teal-400 transition-all active:scale-95 shadow-xl shadow-teal-500/20 disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Commit Changes
              </button>
            </div>
          </div>

          <div className="p-6 border border-red-500/20 bg-red-500/5 rounded-2xl space-y-2">
            <div className="text-[10px] font-black text-red-400 uppercase tracking-widest">Warning</div>
            <p className="text-[11px] text-red-400/60 font-bold uppercase tracking-wider leading-relaxed">
              Enabling maintenance mode blocks most API traffic for customers and owners. Admins can still use this
              dashboard to turn it off.
            </p>
          </div>
        </div>
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 md:p-0">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => !isSaving && setShowConfirm(false)} />
          <div className="relative glass-card border-red-500/30 bg-red-500/5 p-8 max-w-md w-full space-y-8 animate-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center shadow-2xl shadow-red-500/40">
                <AlertTriangle size={32} className="text-white" />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-black italic uppercase text-red-500 tracking-tighter">Confirm Lockout</h3>
                <p className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] leading-relaxed">
                  You are about to initiate global system maintenance. Customer and owner API requests will receive a
                  maintenance response until you disable this.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/30 uppercase tracking-widest pl-1">
                  Review Broadcast Message
                </label>
                <div className="p-4 bg-white/5 border border-white/5 rounded-xl text-xs text-white/60 font-bold leading-relaxed">
                  {status.message || "Scheduled Maintenance"}
                </div>
              </div>

              <div className="flex gap-4 pt-4">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setShowConfirm(false)}
                  className="flex-1 py-4 rounded-xl font-black uppercase tracking-widest text-[10px] text-white/40 hover:bg-white/5 transition-all disabled:opacity-50"
                >
                  Abort
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={async () => {
                    const ok = await handleSave({ enabled: true });
                    if (ok) setShowConfirm(false);
                  }}
                  className="flex-1 py-4 bg-red-500 rounded-xl font-black uppercase tracking-widest text-[10px] text-white hover:bg-red-400 shadow-xl shadow-red-500/20 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSaving ? <Loader2 size={16} className="animate-spin" /> : null}
                  Initiate Lock
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
