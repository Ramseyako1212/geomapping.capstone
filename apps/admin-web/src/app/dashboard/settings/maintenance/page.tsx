"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ShieldAlert,
  Save,
  Loader2,
  AlertTriangle,
  Terminal,
  Info,
  Zap,
  LayoutGrid,
  Smartphone,
  Store,
  MapPin,
  CheckCircle2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";

type MaintenanceStatus = { enabled: boolean; message: string };

const PRESETS = [
  { icon: Zap, label: "Optimization", text: "Server Optimization in progress. We'll be back shortly!" },
  {
    icon: ShieldAlert,
    label: "Security",
    text: "Emergency Security Patching. Thank you for your patience.",
  },
  {
    icon: LayoutGrid,
    label: "Migration",
    text: "Database Migration. The system will be offline for approximately 1 hour.",
  },
  {
    icon: Loader2,
    label: "Bug Fix",
    text: "Critical Bug Fix in progress. Restoring services immediately.",
  },
] as const;

const AFFECTED_SURFACES = [
  { icon: Smartphone, label: "Customer mobile app", detail: "Queue & map requests blocked" },
  { icon: Store, label: "Owner app", detail: "Shop operations paused" },
  { icon: MapPin, label: "Public map API", detail: "Shops & layers unavailable" },
] as const;

export default function MaintenancePage() {
  const { token } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<MaintenanceStatus>({ enabled: false, message: "" });
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [activePreset, setActivePreset] = useState<number | null>(null);

  const displayMessage = (status.message || "Scheduled Maintenance").trim();
  const charCount = status.message.length;

  const fetchStatus = useCallback(async () => {
    if (!token) {
      setIsLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await apiFetch(`/admin/maintenance?t=${Date.now()}`, {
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
      setError("Failed to synchronize with system settings.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setIsLoading(true);
    void fetchStatus();
  }, [fetchStatus]);

  const handleSave = async (overrides?: { enabled?: boolean; message?: string }): Promise<boolean> => {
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
      const res = await apiFetch("/admin/maintenance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(typeof data.error === "string" ? data.error : "Server couldn't save that change");
        return false;
      }

      setSuccess(true);
      setStatus({ enabled: targetEnabled, message: targetMessage });
      await fetchStatus();
      setTimeout(() => setSuccess(false), 2500);
      return true;
    } catch (err) {
      console.error("Save error:", err);
      setError("Can't reach the server.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="dashboard-empty">
        <Loader2 className="w-12 h-12 animate-spin text-teal-500" />
        <span className="text-[10px] font-black tracking-[0.3em] uppercase opacity-40">
          Loading maintenance settings…
        </span>
      </div>
    );
  }

  return (
    <div className="dashboard-page w-full max-w-none animate-in fade-in duration-500">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 dashboard-page-header">
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-3 text-red-500">
            <ShieldAlert size={16} className="animate-pulse shrink-0" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">
              Maintenance controls
            </span>
          </div>
          <h1 className="dashboard-title">Maintenance Mode</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            Temporarily pause the app for everyone
          </p>
        </div>
        {status.enabled ? (
          <div className="glass-card px-4 py-3 border border-red-500/30 bg-red-500/10 shrink-0">
            <p className="text-[10px] font-black text-red-400 uppercase tracking-widest">
              Maintenance is live — customers see the message below
            </p>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        {/* Status + impact */}
        <div className="xl:col-span-3 flex flex-col gap-3">
          <div
            className={`glass-card dashboard-card p-5 border-2 transition-all duration-500 flex-1 flex flex-col ${
              status.enabled ? "border-red-500/50 bg-red-500/5" : "border-teal-500/20 bg-teal-500/5"
            }`}
          >
            <div className="flex flex-col items-center text-center space-y-4 flex-1">
              <div
                className={`w-20 h-20 rounded-full flex items-center justify-center shadow-2xl transition-all duration-500 ${
                  status.enabled ? "bg-red-500 shadow-red-500/40" : "bg-teal-500 shadow-teal-500/40"
                }`}
              >
                <ShieldAlert size={40} className="text-white" />
              </div>
              <div>
                <div className="text-[10px] font-black text-white/30 uppercase tracking-widest mb-1">
                  Status
                </div>
                <div
                  className={`text-2xl font-black italic uppercase ${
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
                  } else if (confirm("Turn off maintenance and restore normal access for customers and owners?")) {
                    void handleSave({ enabled: false });
                  }
                }}
                className={`w-full py-4 rounded-xl font-black uppercase tracking-widest text-[11px] transition-all active:scale-95 disabled:opacity-50 ${
                  status.enabled
                    ? "bg-white text-red-600 hover:bg-white/90"
                    : "bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                {status.enabled ? "Disable Maintenance" : "Enable Maintenance"}
              </button>
            </div>
          </div>

          <div className="glass-card p-4 space-y-3">
            <div className="text-[10px] font-black text-white/30 uppercase tracking-widest">
              What gets blocked
            </div>
            <ul className="space-y-2.5">
              {AFFECTED_SURFACES.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.label} className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                      <Icon size={14} className="text-teal-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white leading-tight">{item.label}</p>
                      <p className="text-[10px] text-white/50 font-medium">{item.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-[10px] font-bold text-teal-400/90 flex items-center gap-1.5 pt-1 border-t border-white/5">
              <CheckCircle2 size={12} />
              Admin dashboard stays online
            </p>
          </div>

          <div className="p-4 border border-red-500/20 bg-red-500/5 rounded-2xl space-y-1.5">
            <div className="text-[10px] font-black text-red-400 uppercase tracking-widest">Warning</div>
            <p className="text-[10px] text-red-400/80 font-bold leading-relaxed">
              Enabling maintenance blocks most API traffic for customers and owners until you disable
              it here.
            </p>
          </div>
        </div>

        {/* Message editor */}
        <div className="xl:col-span-5 flex flex-col">
          <div className="glass-card p-5 space-y-4 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <Terminal size={18} className="text-teal-400" />
                <span className="text-[11px] font-black uppercase tracking-[0.2em]">
                  Maintenance message
                </span>
              </div>
              <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                {charCount === 0 ? "Default if empty" : `${charCount} characters`}
              </span>
            </div>

            <div className="space-y-3">
              <label className="text-[10px] font-black text-white/30 uppercase tracking-widest pl-1">
                Quick message presets
              </label>
              <div className="grid grid-cols-2 gap-2">
                {PRESETS.map((preset, idx) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setActivePreset(idx);
                      setStatus((prev) => ({ ...prev, message: preset.text }));
                    }}
                    className={`flex items-center gap-2.5 p-3 border rounded-xl transition-all text-left ${
                      activePreset === idx
                        ? "bg-teal-500/15 border-teal-500/40"
                        : "bg-white/5 border-white/5 hover:bg-white/10 hover:border-teal-500/30"
                    }`}
                  >
                    <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center border border-teal-500/20 shrink-0">
                      <preset.icon size={14} className="text-teal-400" />
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white">
                      {preset.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={status.message}
              onChange={(e) => {
                setActivePreset(null);
                setStatus((prev) => ({ ...prev, message: e.target.value }));
              }}
              placeholder="Enter maintenance notification message..."
              className="w-full min-h-[140px] flex-1 bg-black/40 border border-white/10 rounded-2xl p-4 text-sm font-bold text-white focus:outline-none focus:border-teal-500/50 transition-colors resize-y leading-relaxed"
            />

            <div className="flex items-start gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
              <Info size={16} className="text-teal-400 shrink-0 mt-0.5" />
              <p className="text-[10px] font-medium text-white/50 leading-relaxed">
                Shown to customers when maintenance is on. <strong className="text-white">Commit Changes</strong>{" "}
                saves the message only. Use Enable Maintenance to turn lockout on.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 mt-auto">
              <div className="flex flex-wrap items-center gap-3 min-h-[28px]">
                {error ? (
                  <div className="flex items-center gap-2 text-red-500">
                    <AlertTriangle size={14} />
                    <span className="text-[10px] font-black uppercase tracking-widest">{error}</span>
                  </div>
                ) : null}
                {success ? (
                  <div className="flex items-center gap-2 text-teal-400">
                    <Save size={14} />
                    <span className="text-[10px] font-black uppercase tracking-widest">
                      Saved
                    </span>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="flex items-center gap-3 px-6 py-3 bg-teal-500 text-white rounded-xl font-black uppercase tracking-widest text-[11px] hover:bg-teal-400 transition-all active:scale-95 shadow-lg shadow-black/30 disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Commit Changes
              </button>
            </div>
          </div>
        </div>

        {/* Customer preview */}
        <div className="xl:col-span-4 flex flex-col">
          <div className="glass-card p-5 flex-1 flex flex-col space-y-4">
            <div className="flex items-center gap-3">
              <Smartphone size={18} className="text-teal-400" />
              <span className="text-[11px] font-black uppercase tracking-[0.2em]">
                Customer Preview
              </span>
            </div>
            <p className="text-[10px] font-bold text-white/50">
              How the message appears when maintenance is {status.enabled ? "active" : "enabled"}:
            </p>

            <div className="flex-1 flex items-center justify-center min-h-[280px]">
              <div className="w-full max-w-[280px] rounded-[2rem] border-4 border-slate-200 bg-white p-6 shadow-md">
                <div className="flex flex-col items-center text-center space-y-4">
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                      status.enabled ? "bg-red-500/90" : "bg-teal-500/90"
                    }`}
                  >
                    <ShieldAlert size={28} className="text-white" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/60">
                      WASHQUEUE
                    </p>
                    <h3 className="text-lg font-black italic uppercase text-white mt-1">
                      {status.enabled ? "Maintenance" : "Preview"}
                    </h3>
                  </div>
                  <p className="text-sm font-bold text-white/90 leading-relaxed min-h-[4.5rem]">
                    {displayMessage}
                  </p>
                  <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full animate-pulse ${
                        status.enabled ? "bg-red-400 w-2/3" : "bg-teal-400/50 w-1/3"
                      }`}
                    />
                  </div>
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/40">
                    Please try again later
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white/5 border border-white/10 p-4 text-center">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/40">
                Lockout
              </p>
              <p
                className={`text-sm font-black mt-1 ${
                  status.enabled ? "text-red-400" : "text-white"
                }`}
              >
                {status.enabled ? "Active" : "Off"}
              </p>
              <p className="text-[10px] font-bold text-white/40 mt-1">
                {status.enabled ? "Customers and owners are blocked from the API" : "Apps work normally"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <div
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => !isSaving && setShowConfirm(false)}
          />
          <div className="relative glass-card border-red-500/30 bg-red-500/5 p-5 max-w-md w-full space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center shadow-2xl shadow-red-500/40">
                <AlertTriangle size={32} className="text-white" />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-black italic uppercase text-red-500 tracking-tighter">
                  Confirm Lockout
                </h3>
                <p className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] leading-relaxed">
                  Customer and owner API requests will receive a maintenance response until you
                  disable this.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/30 uppercase tracking-widest pl-1">
                  Review message
                </label>
                <div className="p-4 bg-white/5 border border-white/5 rounded-xl text-sm text-white font-bold leading-relaxed">
                  {displayMessage}
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 font-semibold">
                  {error}
                </div>
              )}

              <div className="flex gap-4 pt-2">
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
