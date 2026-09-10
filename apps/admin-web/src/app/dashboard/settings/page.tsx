"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Settings as SettingsIcon, ShieldCheck, ShieldAlert, KeyRound, UserCog,
  Bell, History as HistoryIcon, Megaphone, Users as UsersIcon, MapPin,
  Mail, CheckCircle2, AlertCircle, Loader2, Save, Eye, EyeOff, LogOut,
  Server, RefreshCw, Activity, ChevronRight, Lock, Database, CalendarCheck
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";

type Overview = {
  profile: {
    user_id: string;
    email: string;
    role: string;
    is_email_verified: boolean;
    is_active: boolean;
    created_at: string;
    full_name: string | null;
    admin_id: string | null;
    date_assigned: string | null;
    has_password: boolean;
    has_google: boolean;
  };
  security: {
    active_sessions: number;
    sessions_available?: boolean;
    last_login_at: string | null;
    last_login_ip: string | null;
  };
  platform: {
    total_users: number;
    total_shops: number;
    total_appointments: number;
  };
  maintenance: { enabled: boolean; message: string };
};

const formatDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
};

export default function SettingsPage() {
  const { token, user } = useAuth();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Profile form
  const [fullName, setFullName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameSuccess, setNameSuccess] = useState(false);

  // Password form
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);

  // Sign out other sessions
  const [signingOut, setSigningOut] = useState(false);
  const [signOutSuccess, setSignOutSuccess] = useState(false);
  const [signOutMessage, setSignOutMessage] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const fetchOverview = useCallback(async (opts?: { silent?: boolean }) => {
    if (!token) return;
    if (!opts?.silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await apiFetch("/admin/profile/overview", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `Server error (${res.status})`);
      setOverview(data);
      setFullName(data.profile?.full_name || "");
    } catch (err: any) {
      if (!opts?.silent) {
        setError(err.message || "Failed to load settings");
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => { void fetchOverview(); }, [fetchOverview]);

  const handleNameSave = async () => {
    if (!token) return;
    setSavingName(true);
    setNameSuccess(false);
    try {
      const res = await apiFetch("/admin/profile", {
        method: "PATCH",
        cache: "no-store",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ full_name: fullName }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Update failed");
      setNameSuccess(true);
      setTimeout(() => setNameSuccess(false), 2500);
      await fetchOverview({ silent: true });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingName(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPwError(null);
    setPwSuccess(false);
    if (pwNew !== pwConfirm) {
      setPwError("New password and confirmation do not match");
      return;
    }
    setSavingPw(true);
    try {
      const res = await apiFetch("/admin/profile/password", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          current_password: pwCurrent,
          new_password: pwNew,
          confirm_password: pwConfirm,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Password change failed");
      setPwSuccess(true);
      setPwCurrent(""); setPwNew(""); setPwConfirm("");
      await fetchOverview({ silent: true });
      setTimeout(() => setPwSuccess(false), 4000);
    } catch (err: any) {
      setPwError(err.message);
    } finally {
      setSavingPw(false);
    }
  };

  const handleSignOutOthers = async () => {
    if (!token) return;
    const others = Math.max(0, (overview?.security.active_sessions ?? 0) - 1);
    if (others <= 0) {
      setSignOutError(null);
      setSignOutSuccess(true);
      setSignOutMessage("No other sessions are active on this account.");
      setTimeout(() => {
        setSignOutSuccess(false);
        setSignOutMessage(null);
      }, 4000);
      return;
    }
    if (
      !confirm(
        `Sign out ${others} other session${others === 1 ? "" : "s"} on this account? You will stay signed in here.`
      )
    ) {
      return;
    }
    setSigningOut(true);
    setSignOutSuccess(false);
    setSignOutMessage(null);
    setSignOutError(null);
    try {
      const res = await apiFetch("/admin/profile/sign-out-others", {
        method: "POST",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed");
      const revoked = typeof data.revoked === "number" ? data.revoked : others;
      setSignOutSuccess(true);
      setSignOutMessage(
        revoked > 0
          ? `Signed out ${revoked} other session${revoked === 1 ? "" : "s"}.`
          : "No other sessions were active.",
      );
      await fetchOverview({ silent: true });
      setTimeout(() => {
        setSignOutSuccess(false);
        setSignOutMessage(null);
      }, 4000);
    } catch (err: any) {
      setSignOutError(err.message);
    } finally {
      setSigningOut(false);
    }
  };

  if (loading) {
    return (
      <div className="dashboard-empty">
        <Loader2 className="w-12 h-12 animate-spin text-teal-500" />
        <span className="text-[10px] font-black tracking-[0.3em] uppercase opacity-40">Loading Settings…</span>
      </div>
    );
  }

  return (
    <div className="dashboard-page animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 dashboard-page-header">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <SettingsIcon size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Admin Control Center</span>
          </div>
          <h1 className="dashboard-title">Settings</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            Account · Security · Platform · Diagnostics
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchOverview()}
          className="self-start md:self-end flex items-center gap-2 px-4 py-3 bg-white/5 hover:bg-white/10 rounded-2xl text-[10px] font-black tracking-widest uppercase transition-all"
        >
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-widest flex items-center gap-2">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      {/* ─────────── SECTION 1 · MY ACCOUNT ─────────── */}
      <SectionHeader icon={UserCog} title="My Account" subtitle="Identity, profile name, and personal details" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Identity card */}
        <div className="glass-card dashboard-card lg:col-span-1">
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="w-20 h-20 rounded-2xl bg-teal-500 flex items-center justify-center shadow-2xl shadow-teal-500/30 text-3xl font-black text-white">
              {(overview?.profile.full_name || user?.email || "A").charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="text-xl font-black italic uppercase tracking-tight">
                {overview?.profile.full_name || "Unnamed Admin"}
              </div>
              <div className="text-[10px] font-black text-teal-400 tracking-widest uppercase mt-1">
                {overview?.profile.role} · {overview?.profile.is_active ? "Active" : "Inactive"}
              </div>
            </div>
            <div className="w-full pt-4 border-t border-white/5 space-y-2">
              <Field label="Email" value={overview?.profile.email || "—"} icon={Mail} />
              <Field label="Verified" value={overview?.profile.is_email_verified ? "Yes" : "No"} icon={CheckCircle2} valueClass={overview?.profile.is_email_verified ? "text-teal-400" : "text-amber-400"} />
              <Field label="Joined" value={formatDate(overview?.profile.created_at)} />
              <Field label="Assigned" value={formatDate(overview?.profile.date_assigned)} />
              <Field label="Auth method" value={[
                overview?.profile.has_password ? "Password" : null,
                overview?.profile.has_google ? "Google" : null,
              ].filter(Boolean).join(" + ") || "—"} />
            </div>
          </div>
        </div>

        {/* Update display name */}
        <div className="glass-card dashboard-card lg:col-span-2 space-y-4">
          <div className="flex items-center gap-2">
            <UserCog size={16} className="text-teal-400" />
            <span className="text-[11px] font-black uppercase tracking-[0.2em]">Display Name</span>
          </div>
          <p className="text-[11px] text-white/40 font-bold uppercase tracking-widest leading-relaxed">
            How you appear in audit logs, approvals, and announcements. Customers and owners never see this.
          </p>
          <div className="flex flex-col md:flex-row gap-3">
            <input
              type="text"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              maxLength={80}
              placeholder="e.g. Juan Dela Cruz"
              className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm font-bold text-white/90 focus:outline-none focus:border-teal-500/50"
            />
            <button
              type="button"
              onClick={handleNameSave}
              disabled={savingName || !fullName.trim() || fullName.trim() === (overview?.profile.full_name || "")}
              className="flex items-center gap-2 px-6 py-3 bg-teal-500 text-white rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-teal-400 disabled:opacity-40 disabled:pointer-events-none transition-all"
            >
              {savingName ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save
            </button>
          </div>
          {nameSuccess && (
            <div className="flex items-center gap-2 text-teal-400 text-[10px] font-black uppercase tracking-widest">
              <CheckCircle2 size={12} /> Saved
            </div>
          )}
        </div>
      </div>

      {/* ─────────── SECTION 2 · SECURITY ─────────── */}
      <SectionHeader icon={ShieldCheck} title="Security" subtitle="Password, sessions, and recent activity" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Security stats */}
        <div className="glass-card dashboard-card lg:col-span-1 space-y-5">
          <div className="flex items-center gap-2">
            <Activity size={16} className="text-teal-400" />
            <span className="text-[11px] font-black uppercase tracking-[0.2em]">Activity</span>
          </div>
          <div className="space-y-4">
            <Field label="Last login" value={formatDate(overview?.security.last_login_at)} />
            <Field label="Last login IP" value={overview?.security.last_login_ip || "—"} mono />
            <Field
              label="Active sessions"
              value={String(overview?.security.active_sessions ?? 0)}
              valueClass={(overview?.security.active_sessions ?? 0) > 1 ? "text-amber-400" : "text-teal-400"}
            />
          </div>
          {overview?.security.sessions_available === false && (
            <p className="text-[10px] text-amber-400/80 font-bold uppercase tracking-widest leading-relaxed">
              Session tracking is not set up yet. Run add_refresh_tokens.sql in Supabase, then log out and back in.
            </p>
          )}
          {overview?.security.sessions_available !== false && (overview?.security.active_sessions ?? 0) === 0 && (
            <p className="text-[10px] text-white/35 font-bold uppercase tracking-widest leading-relaxed">
              No sessions registered yet. Log out and log back in to register this browser.
            </p>
          )}
          {overview?.security.sessions_available !== false && (overview?.security.active_sessions ?? 0) === 1 && (
            <p className="text-[10px] text-white/35 font-bold uppercase tracking-widest leading-relaxed">
              Only this browser session is registered. Open admin on another device and log in to see multiple sessions here.
            </p>
          )}
          <button
            type="button"
            onClick={handleSignOutOthers}
            disabled={signingOut}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl text-[10px] font-black uppercase tracking-widest border border-red-500/20 transition-all disabled:opacity-50"
          >
            {signingOut ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />}
            Sign out other sessions
          </button>
          {signOutError && (
            <div className="text-red-400 text-[10px] font-black uppercase tracking-widest text-center">
              {signOutError}
            </div>
          )}
          {signOutSuccess && signOutMessage && (
            <div className="text-teal-400 text-[10px] font-black uppercase tracking-widest text-center">
              {signOutMessage}
            </div>
          )}
        </div>

        {/* Change password */}
        <form onSubmit={handlePasswordChange} className="glass-card dashboard-card lg:col-span-2 space-y-5">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-teal-400" />
            <span className="text-[11px] font-black uppercase tracking-[0.2em]">Change Password</span>
          </div>
          <p className="text-[11px] text-white/40 font-bold uppercase tracking-widest leading-relaxed">
            Min 8 chars · 1 uppercase · 1 number. Successful change revokes all other sessions.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <PwInput value={pwCurrent} onChange={setPwCurrent} placeholder="Current password" show={showPw} />
            <PwInput value={pwNew} onChange={setPwNew} placeholder="New password" show={showPw} />
            <PwInput value={pwConfirm} onChange={setPwConfirm} placeholder="Confirm new" show={showPw} />
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowPw(s => !s)}
              className="flex items-center gap-2 text-[10px] font-black tracking-widest uppercase text-white/40 hover:text-white/70"
            >
              {showPw ? <EyeOff size={12} /> : <Eye size={12} />}
              {showPw ? "Hide" : "Show"} passwords
            </button>
            <div className="flex items-center gap-3">
              {pwSuccess && (
                <span className="flex items-center gap-1 text-teal-400 text-[10px] font-black uppercase tracking-widest">
                  <CheckCircle2 size={12} /> Updated
                </span>
              )}
              {pwError && (
                <span className="flex items-center gap-1 text-red-400 text-[10px] font-black uppercase tracking-widest">
                  <AlertCircle size={12} /> {pwError}
                </span>
              )}
              <button
                type="submit"
                disabled={savingPw || !pwCurrent || !pwNew || !pwConfirm}
                className="flex items-center gap-2 px-5 py-3 bg-teal-500 text-white rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-teal-400 disabled:opacity-40 disabled:pointer-events-none transition-all"
              >
                {savingPw ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}
                Update password
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* ─────────── SECTION 3 · PLATFORM OPERATIONS ─────────── */}
      <SectionHeader icon={Server} title="Platform Operations" subtitle="Tools you'll reach for daily" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <OpsCard
          href="/dashboard/settings/maintenance"
          icon={ShieldAlert}
          title="Maintenance Mode"
          description="Globally lock the platform for migrations or incidents."
          status={overview?.maintenance.enabled ? "Active" : "Offline"}
          tone={overview?.maintenance.enabled ? "danger" : "ok"}
        />
        <OpsCard
          href="/dashboard/bookings"
          icon={CalendarCheck}
          title="Booking Logs"
          description="All customer appointments and owner walk-ins across shops."
        />
        <OpsCard
          href="/dashboard/logs"
          icon={HistoryIcon}
          title="System Logs"
          description="Audit trail of every important platform event."
        />
        <OpsCard
          href="/dashboard/approvals"
          icon={ShieldCheck}
          title="Approvals"
          description="Review pending shop registrations and decision history."
        />
        <OpsCard
          href="/dashboard/announcements"
          icon={Megaphone}
          title="Announcements"
          description="Broadcast notifications to customers, owners, or all users."
        />
        <OpsCard
          href="/dashboard/users"
          icon={UsersIcon}
          title="Platform Users"
          description="Owners, customers, admins — verify and deactivate."
        />
        <OpsCard
          href="/dashboard/network"
          icon={MapPin}
          title="Facilities"
          description="Spatial view of every approved shop and active queue."
        />
      </div>

      {/* ─────────── SECTION 4 · PLATFORM SNAPSHOT ─────────── */}
      <SectionHeader icon={Database} title="Platform Snapshot" subtitle="Live aggregates pulled from the database" />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="USERS" value={overview?.platform.total_users ?? 0} icon={UsersIcon} />
        <Stat label="ACTIVE SHOPS" value={overview?.platform.total_shops ?? 0} icon={MapPin} />
        <Stat label="APPOINTMENTS" value={overview?.platform.total_appointments ?? 0} icon={Activity} />
        <Stat
          label="MAINTENANCE"
          value={overview?.maintenance.enabled ? "ON" : "OFF"}
          icon={ShieldAlert}
          tone={overview?.maintenance.enabled ? "danger" : "ok"}
        />
      </div>

      {/* ─────────── SECTION 5 · ABOUT ─────────── */}
      <SectionHeader icon={Bell} title="About this build" subtitle="Reference info for support and audits" />
      <div className="glass-card dashboard-card grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-[11px]">
        <Field label="Application" value="WashQueue Admin Console" />
        <Field label="API base" value={process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api"} mono />
        <Field label="Admin user ID" value={overview?.profile.user_id || "—"} mono />
        <Field label="Admin profile ID" value={overview?.profile.admin_id || "—"} mono />
        <Field label="Browser" value={typeof navigator !== "undefined" ? navigator.userAgent : "—"} mono />
        <Field label="Page generated" value={formatDate(new Date().toISOString())} />
      </div>
    </div>
  );
}

/* ──────────────── Subcomponents ──────────────── */

function SectionHeader({
  icon: Icon, title, subtitle,
}: { icon: any; title: string; subtitle: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center">
        <Icon size={16} className="text-teal-400" />
      </div>
      <div>
        <div className="text-xl font-black italic uppercase tracking-tighter">{title}</div>
        <div className="text-[10px] font-black text-white/30 uppercase tracking-[0.25em]">{subtitle}</div>
      </div>
    </div>
  );
}

function Field({
  label, value, icon: Icon, mono, valueClass,
}: { label: string; value: string; icon?: any; mono?: boolean; valueClass?: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-2 text-[9px] font-black text-white/30 uppercase tracking-widest pt-0.5">
        {Icon && <Icon size={11} />}
        {label}
      </div>
      <div className={`text-right break-all ${mono ? "font-mono text-[10px] text-white/70" : "font-bold text-[11px]"} ${valueClass || "text-white/80"}`}>
        {value}
      </div>
    </div>
  );
}

function PwInput({
  value, onChange, placeholder, show,
}: { value: string; onChange: (v: string) => void; placeholder: string; show: boolean }) {
  return (
    <input
      type={show ? "text" : "password"}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      autoComplete="new-password"
      className="bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:outline-none focus:border-teal-500/50 placeholder:text-white/20"
    />
  );
}

function OpsCard({
  href, icon: Icon, title, description, status, tone = "neutral",
}: {
  href: string;
  icon: any;
  title: string;
  description: string;
  status?: string;
  tone?: "ok" | "danger" | "neutral";
}) {
  const toneClass =
    tone === "danger"
      ? "text-red-400 bg-red-500/10 border-red-500/30"
      : tone === "ok"
        ? "text-teal-400 bg-teal-500/10 border-teal-500/30"
        : "text-white/40 bg-white/5 border-white/10";
  return (
    <Link
      href={href}
      className="glass-card dashboard-card group hover:bg-white/5 transition-all flex flex-col gap-4 cursor-pointer"
    >
      <div className="flex items-center justify-between">
        <div className="w-11 h-11 rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center">
          <Icon size={18} className="text-teal-400" />
        </div>
        {status && (
          <span className={`px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest ${toneClass}`}>
            {status}
          </span>
        )}
      </div>
      <div>
        <div className="text-base font-black tracking-tight">{title}</div>
        <div className="text-[10px] font-bold text-white/40 uppercase tracking-widest mt-1 leading-relaxed">
          {description}
        </div>
      </div>
      <div className="flex items-center gap-1 text-[10px] font-black text-teal-400 uppercase tracking-widest mt-auto group-hover:gap-2 transition-all">
        Open <ChevronRight size={12} />
      </div>
    </Link>
  );
}

function Stat({
  label, value, icon: Icon, tone = "neutral",
}: { label: string; value: string | number; icon: any; tone?: "ok" | "danger" | "neutral" }) {
  const valueColor =
    tone === "danger" ? "text-red-400"
      : tone === "ok" ? "text-teal-400"
        : "text-white";
  return (
    <div className="glass-card dashboard-card border-l-4 border-l-teal-500/40">
      <div className="flex items-center justify-between mb-3">
        <div className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">{label}</div>
        <Icon size={14} className="text-white/30" />
      </div>
      <div className={`text-3xl font-black tracking-tighter ${valueColor}`}>{value}</div>
    </div>
  );
}
