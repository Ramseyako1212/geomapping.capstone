"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  History, Search, ChevronDown, ChevronUp,
  ShieldCheck, ShieldAlert, AlertTriangle, Info,
  Clock, User as UserIcon, Activity,
  RefreshCw, Download, Filter, X, Copy, Check
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import {
  ADMIN_BACKGROUND_POLL_MS,
  useVisibilityAwarePoll,
} from "@/lib/useVisibilityAwarePoll";
import DashboardSelect from "@/components/DashboardSelect";

const SEVERITY_OPTIONS = [
  { value: "", label: "All severities" },
  { value: "info", label: "Info" },
  { value: "warning", label: "Warning" },
  { value: "critical", label: "Critical" },
];

const ACTOR_ROLE_OPTIONS = [
  { value: "", label: "All actors" },
  { value: "admin", label: "Admin" },
  { value: "owner", label: "Owner" },
  { value: "customer", label: "Customer" },
  { value: "system", label: "System" },
];

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200].map((n) => ({
  value: String(n),
  label: `${n}/page`,
}));

type Severity = 'info' | 'warning' | 'critical';
type ActorRole = 'admin' | 'owner' | 'customer' | 'system';

interface AuditLog {
  log_id: string;
  action_type: string;
  actor_id: string | null;
  actor_role: ActorRole | string;
  actor_name?: string | null;
  actor_email?: string | null;
  target_id?: string | null;
  target_type?: string | null;
  details: any;
  severity: Severity;
  ip_address?: string | null;
  created_at: string;
}

interface LogsStats {
  last24h: { total: number; info: number; warning: number; critical: number };
  last7d:  { total: number; info: number; warning: number; critical: number };
  topActions: { action_type: string; count: number }[];
  actionTypes: string[];
  total: number;
}

const ACTION_LABELS: Record<string, string> = {
  // Auth
  LOGIN_SUCCESS: 'Login success',
  LOGIN_FAILED: 'Login failed',
  ACCOUNT_REGISTERED: 'Account registered',
  EMAIL_VERIFIED: 'Email verified',
  ROLE_SELECTED: 'Role selected',
  PASSWORD_CHANGED: 'Password changed',
  PASSWORD_CHANGE_FAILED: 'Password change failed',
  PASSWORD_RESET_REQUESTED: 'Password reset requested',
  PASSWORD_RESET_COMPLETED: 'Password reset completed',
  ACCOUNT_DEACTIVATED: 'Account deactivated',
  // Users (admin)
  USER_STATUS_TOGGLE: 'User status changed',
  USER_DELETED: 'User deleted',
  CUSTOMER_PROFILE_REMOVED: 'Customer profile removed',
  // Shops
  SHOP_REGISTRATION_SUBMITTED: 'Shop registration submitted',
  SHOP_APPROVED: 'Shop approved',
  SHOP_REJECTED: 'Shop rejected',
  SHOP_RETURNED: 'Shop returned for updates',
  SHOP_PROFILE_UPDATED: 'Shop profile updated',
  SHOP_HOURS_UPDATED: 'Shop hours updated',
  SHOP_SETTINGS_UPDATED: 'Shop settings updated',
  SHOP_LOCATION_UPDATED: 'Shop location updated',
  SHOP_ANNOUNCEMENT_POSTED: 'Shop announcement posted',
  SERVICE_ADDED: 'Service added',
  SERVICE_UPDATED: 'Service updated',
  SERVICE_DELETED: 'Service deleted',
  // Staff
  STAFF_ADDED: 'Staff added',
  STAFF_UPDATED: 'Staff updated',
  STAFF_DEACTIVATED: 'Staff deactivated',
  STAFF_ACTIVATED: 'Staff activated',
  STAFF_DELETED: 'Staff deleted',
  // Bookings / queue
  BOOKING_CREATED: 'Booking created',
  BOOKING_CANCELLED: 'Booking cancelled',
  BOOKING_COMPLETED: 'Booking completed',
  BOOKING_CONFIRMED: 'Booking confirmed',
  BOOKING_IN_PROGRESS: 'Booking in progress',
  BOOKING_NO_SHOW: 'Auto no-show',
  WALKIN_ADDED: 'Walk-in added',
  CUSTOMER_CHECKED_IN: 'Customer checked in',
  QUEUE_STATUS_CHANGED: 'Queue status changed',
  QUEUE_ENTRY_REMOVED: 'Queue entry removed',
  // Loyalty / feedback
  POINTS_REDEEMED: 'Points redeemed',
  FEEDBACK_SUBMITTED: 'Feedback submitted',
  // System / Admin
  MAINTENANCE_TOGGLE: 'Maintenance toggled',
  ANNOUNCEMENT_BROADCAST: 'Announcement broadcast',
  MAP_LAYER_ADDED: 'Map layer added',
  MAP_LAYER_UPDATED: 'Map layer updated',
  MAP_LAYER_REMOVED: 'Map layer removed',
  ADMIN_PROFILE_UPDATED: 'Admin profile updated',
  ADMIN_SESSIONS_REVOKED: 'Admin sessions revoked',
  ROLE_ACCESS_DENIED: 'Role access denied',
};

const prettyAction = (a: string) =>
  ACTION_LABELS[a] || a.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

const severityClass = (s: Severity) =>
  s === 'critical'
    ? 'text-red-400 bg-red-500/10 border-red-500/30'
    : s === 'warning'
      ? 'text-amber-400 bg-amber-500/10 border-amber-500/30'
      : 'text-teal-400 bg-teal-500/10 border-teal-500/30';

const SeverityIcon = ({ s }: { s: Severity }) =>
  s === 'critical' ? <ShieldAlert className="w-3.5 h-3.5" />
    : s === 'warning' ? <AlertTriangle className="w-3.5 h-3.5" />
      : <ShieldCheck className="w-3.5 h-3.5" />;

const roleColor = (r: string) =>
  r === 'admin' ? 'text-red-400'
    : r === 'owner' ? 'text-amber-400'
      : r === 'customer' ? 'text-blue-400'
        : 'text-white/40';

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
};

// ─── Human-friendly payload summary (per action type) ────────────────────────
// Returns short lines like "Maintenance turned OFF" with relevant fields.
// Returning [] hides the Payload panel for that event.
const summarizePayload = (
  actionType: string,
  details: any
): { label: string; value: string }[] => {
  if (!details || typeof details !== 'object') return [];

  const out: { label: string; value: string }[] = [];

  switch (actionType) {
    case 'MAINTENANCE_TOGGLE':
    case 'MAINTENANCE_UPDATED': {
      const enabled = details.enabled === true || details.enabled === 'true';
      out.push({ label: 'New state', value: enabled ? 'ON (site locked)' : 'OFF (site live)' });
      if (typeof details.message === 'string' && details.message.trim()) {
        out.push({ label: 'Message', value: details.message });
      }
      return out;
    }
    case 'USER_STATUS_TOGGLE': {
      if (typeof details.is_active === 'boolean') {
        out.push({ label: 'New state', value: details.is_active ? 'Active' : 'Deactivated' });
      }
      if (details.role) out.push({ label: 'Role', value: String(details.role) });
      if (details.email) out.push({ label: 'Email', value: String(details.email) });
      return out;
    }
    case 'USER_DELETED': {
      if (details.email) out.push({ label: 'Email', value: String(details.email) });
      if (details.role) out.push({ label: 'Role', value: String(details.role) });
      return out;
    }
    case 'SHOP_APPROVED':
    case 'SHOP_REJECTED':
    case 'SHOP_RETURNED': {
      if (details.shop_name) out.push({ label: 'Shop', value: String(details.shop_name) });
      if (details.owner_email) out.push({ label: 'Owner', value: String(details.owner_email) });
      if (details.reason) out.push({ label: 'Reason', value: String(details.reason) });
      return out;
    }
    case 'SHOP_REGISTRATION_SUBMITTED': {
      if (details.shop_name) out.push({ label: 'Shop', value: String(details.shop_name) });
      if (details.address) out.push({ label: 'Address', value: String(details.address) });
      return out;
    }
    case 'SHOP_PROFILE_UPDATED':
    case 'SHOP_SETTINGS_UPDATED':
    case 'STAFF_UPDATED':
    case 'SERVICE_UPDATED': {
      const fields = details.changed_fields ?? details.fields;
      if (Array.isArray(fields) && fields.length) {
        out.push({ label: 'Changed', value: fields.join(', ') });
      }
      if (details.shop_name) out.push({ label: 'Shop', value: String(details.shop_name) });
      if (details.full_name) out.push({ label: 'Name', value: String(details.full_name) });
      if (details.service_name) out.push({ label: 'Service', value: String(details.service_name) });
      return out;
    }
    case 'SHOP_HOURS_UPDATED':
      if (details.days_set !== undefined) out.push({ label: 'Days set', value: String(details.days_set) });
      return out;
    case 'SHOP_LOCATION_UPDATED':
      if (details.source) out.push({ label: 'Source', value: String(details.source) });
      if (details.latitude !== undefined) out.push({ label: 'Lat', value: String(details.latitude) });
      if (details.longitude !== undefined) out.push({ label: 'Lng', value: String(details.longitude) });
      return out;
    case 'SHOP_ANNOUNCEMENT_POSTED':
      if (details.title) out.push({ label: 'Title', value: String(details.title) });
      if (details.visibility) out.push({ label: 'Visibility', value: String(details.visibility) });
      return out;
    case 'SERVICE_ADDED':
    case 'SERVICE_DELETED':
      if (details.service_name) out.push({ label: 'Service', value: String(details.service_name) });
      if (details.price !== undefined) out.push({ label: 'Price', value: String(details.price) });
      if (details.method) out.push({ label: 'Method', value: String(details.method) });
      return out;
    case 'STAFF_ADDED':
    case 'STAFF_DEACTIVATED':
    case 'STAFF_ACTIVATED':
    case 'STAFF_DELETED':
      if (details.full_name) out.push({ label: 'Name', value: String(details.full_name) });
      if (details.position) out.push({ label: 'Position', value: String(details.position) });
      return out;
    case 'BOOKING_CREATED':
    case 'BOOKING_CANCELLED':
    case 'BOOKING_COMPLETED':
    case 'BOOKING_CONFIRMED':
    case 'BOOKING_IN_PROGRESS':
    case 'BOOKING_NO_SHOW':
    case 'WALKIN_ADDED':
    case 'CUSTOMER_CHECKED_IN': {
      if (details.previous_status) out.push({ label: 'Previous', value: String(details.previous_status) });
      if (details.by) out.push({ label: 'By', value: String(details.by) });
      if (details.customer_name) out.push({ label: 'Customer', value: String(details.customer_name) });
      if (details.queue_position !== undefined) out.push({ label: 'Position', value: String(details.queue_position) });
      if (details.shop_id) out.push({ label: 'Shop', value: String(details.shop_id) });
      return out;
    }
    case 'QUEUE_STATUS_CHANGED':
      if (details.from) out.push({ label: 'From', value: String(details.from) });
      if (details.to) out.push({ label: 'To', value: String(details.to) });
      return out;
    case 'QUEUE_ENTRY_REMOVED':
      if (details.previous_status) out.push({ label: 'Previous', value: String(details.previous_status) });
      return out;
    case 'POINTS_REDEEMED':
      if (details.shop_name) out.push({ label: 'Shop', value: String(details.shop_name) });
      if (details.points !== undefined) out.push({ label: 'Points', value: String(details.points) });
      if (details.new_balance !== undefined) out.push({ label: 'New balance', value: String(details.new_balance) });
      return out;
    case 'FEEDBACK_SUBMITTED':
      if (details.emoji_rating) out.push({ label: 'Rating', value: String(details.emoji_rating) });
      if (details.has_review !== undefined) out.push({ label: 'Has review', value: details.has_review ? 'Yes' : 'No' });
      return out;
    case 'ACCOUNT_REGISTERED':
    case 'EMAIL_VERIFIED':
    case 'ROLE_SELECTED':
    case 'ACCOUNT_DEACTIVATED':
      if (details.email) out.push({ label: 'Email', value: String(details.email) });
      if (details.method) out.push({ label: 'Method', value: String(details.method) });
      if (details.role) out.push({ label: 'Role', value: String(details.role) });
      return out;
    case 'ANNOUNCEMENT_BROADCAST': {
      if (details.target_audience) out.push({ label: 'Audience', value: String(details.target_audience) });
      if (details.title) out.push({ label: 'Title', value: String(details.title) });
      if (details.recipients !== undefined) out.push({ label: 'Recipients', value: String(details.recipients) });
      return out;
    }
    case 'LOGIN_SUCCESS':
    case 'LOGIN_FAILED':
    case 'PASSWORD_RESET_REQUESTED':
    case 'PASSWORD_RESET_COMPLETED':
    case 'PASSWORD_CHANGED':
    case 'PASSWORD_CHANGE_FAILED': {
      if (details.email) out.push({ label: 'Email', value: String(details.email) });
      if (details.reason) out.push({ label: 'Reason', value: String(details.reason) });
      return out;
    }
    case 'MAP_LAYER_ADDED':
    case 'MAP_LAYER_UPDATED':
    case 'MAP_LAYER_REMOVED': {
      if (details.type) out.push({ label: 'Type', value: String(details.type) });
      if (details.name) out.push({ label: 'Name', value: String(details.name) });
      if (details.address) out.push({ label: 'Address', value: String(details.address) });
      if (details.is_active !== undefined) {
        out.push({ label: 'Active', value: details.is_active ? 'Yes' : 'No' });
      }
      if (Array.isArray(details.changed_fields) && details.changed_fields.length) {
        out.push({ label: 'Changed', value: details.changed_fields.join(', ') });
      }
      return out;
    }
    case 'ADMIN_PROFILE_UPDATED': {
      if (details.full_name) out.push({ label: 'Full name', value: String(details.full_name) });
      return out;
    }
    case 'ADMIN_SESSIONS_REVOKED': {
      const revokedCount = details.revoked ?? details.count;
      if (revokedCount !== undefined) out.push({ label: 'Sessions revoked', value: String(revokedCount) });
      return out;
    }
    case 'ROLE_ACCESS_DENIED': {
      if (details.actual) out.push({ label: 'Signed-in as', value: String(details.actual) });
      if (details.required) {
        const req = Array.isArray(details.required) ? details.required.join(', ') : String(details.required);
        out.push({ label: 'Route requires', value: req });
      }
      if (details.method) out.push({ label: 'Method', value: String(details.method) });
      if (details.route || details.path) {
        out.push({ label: 'API path', value: String(details.route || details.path) });
      }
      return out;
    }
  }

  // Fallback: surface the most useful primitive keys, skip noisy ones.
  const skip = new Set(['shop_id', 'user_id', 'admin_id', 'target_id', 'token']);
  for (const [k, v] of Object.entries(details)) {
    if (skip.has(k)) continue;
    if (v === null || v === undefined) continue;
    if (typeof v === 'object') continue;
    const label = k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    out.push({ label, value: String(v) });
    if (out.length >= 5) break;
  }
  return out;
};

const isPayloadInteresting = (details: any) => {
  if (!details) return false;
  if (typeof details !== 'object') return false;
  if (Array.isArray(details)) return details.length > 0;
  return Object.keys(details).length > 0;
};

const CopyButton: React.FC<{ text: string }> = ({ text }) => {
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore
    }
  };
  return (
    <button
      onClick={onCopy}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 hover:border-white/30 hover:bg-white/5 text-xs text-white/80 transition-colors"
      title="Copy JSON"
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
};

export default function SystemLogsPanel({ embedded = false }: { embedded?: boolean }) {
  const { token } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [stats, setStats] = useState<LogsStats | null>(null);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const [rawJsonOpen, setRawJsonOpen] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [severity, setSeverity] = useState<string>("");
  const [actorRole, setActorRole] = useState<string>("");
  const [actionType, setActionType] = useState<string>("");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  // Pagination
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(0);

  // Auto-refresh
  const [autoRefresh, setAutoRefresh] = useState(false);

  const fetchLogs = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", String(pageSize));
      params.set("offset", String(page * pageSize));
      if (searchTerm.trim()) params.set("q", searchTerm.trim());
      if (severity) params.set("severity", severity);
      if (actorRole) params.set("actor_role", actorRole);
      if (actionType) params.set("action_type", actionType);
      if (dateFrom) params.set("date_from", new Date(dateFrom).toISOString());
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        params.set("date_to", end.toISOString());
      }

      const res = await apiFetch(`/admin/logs?${params.toString()}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(typeof data.error === "string" ? data.error : `Server error (${res.status})`);
        return;
      }
      setLogs(data.data || []);
      setTotal(data.total || 0);
    } catch (err) {
      console.error("Fetch logs error:", err);
      setError("Network error while loading logs.");
    } finally {
      setIsLoading(false);
    }
  }, [token, pageSize, page, searchTerm, severity, actorRole, actionType, dateFrom, dateTo]);

  const fetchStats = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch("/admin/logs/stats", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setStats(data.stats);
      }
    } catch (err) {
      console.error("Fetch stats error:", err);
    }
  }, [token]);

  useEffect(() => {
    setIsLoading(true);
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats, page, severity, actorRole, actionType]);

  const pollLogsAndStats = useCallback(() => {
    void fetchLogs();
    void fetchStats();
  }, [fetchLogs, fetchStats]);

  useVisibilityAwarePoll(pollLogsAndStats, ADMIN_BACKGROUND_POLL_MS, autoRefresh);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const clearFilters = () => {
    setSearchTerm("");
    setSeverity("");
    setActorRole("");
    setActionType("");
    setDateFrom("");
    setDateTo("");
    setPage(0);
  };

  const exportCsv = () => {
    if (logs.length === 0) return;
    const header = ["timestamp", "severity", "action_type", "actor_role", "actor_name", "actor_id", "target_type", "target_id", "ip_address", "details"];
    const rows = logs.map(l => [
      l.created_at,
      l.severity,
      l.action_type,
      l.actor_role,
      l.actor_name ?? "",
      l.actor_id ?? "",
      l.target_type ?? "",
      l.target_id ?? "",
      l.ip_address ?? "",
      JSON.stringify(l.details ?? {}),
    ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `system-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasActiveFilter = !!(searchTerm || severity || actorRole || actionType || dateFrom || dateTo);

  const statCards = useMemo(() => {
    const s = stats?.last24h ?? { total: 0, info: 0, warning: 0, critical: 0 };
    return [
      { label: "EVENTS · LAST 24H", value: s.total, color: "text-white" },
      { label: "INFORMATIONAL", value: s.info, color: "text-teal-400" },
      { label: "WARNINGS", value: s.warning, color: "text-amber-400" },
      { label: "CRITICAL", value: s.critical, color: "text-red-400" },
    ];
  }, [stats]);

  const actionTypeOptions = useMemo(
    () => [
      { value: "", label: "All events" },
      ...(stats?.actionTypes ?? []).map((a) => ({
        value: a,
        label: prettyAction(a),
      })),
    ],
    [stats?.actionTypes]
  );

  return (
    <div className={embedded ? "space-y-4 animate-in fade-in duration-300" : "dashboard-page animate-in fade-in duration-500"}>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 dashboard-page-header">
        {!embedded && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Activity size={16} className="animate-pulse" />
            <span className="text-xs font-black tracking-wide uppercase">Audit Trail Active</span>
          </div>
          <h1 className="dashboard-title flex items-center gap-4">
            <History className="w-10 h-10 text-teal-400" />
            System Logs
          </h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            Customer &amp; owner activity · Authentication · Approvals · Operations
          </p>
        </div>
        )}

        <div className={`flex flex-wrap items-center gap-2 ${embedded ? "ml-auto" : ""}`}>
          <button
            type="button"
            onClick={() => { void fetchLogs(); void fetchStats(); }}
            className="flex items-center gap-2 px-3 py-2 bg-white/5 hover:bg-white/10 rounded-2xl text-xs font-black tracking-wide uppercase transition-all"
            title="Refresh"
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <label className="flex items-center gap-2 px-3 py-2 bg-white/5 rounded-2xl text-xs font-black tracking-wide uppercase cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={e => setAutoRefresh(e.target.checked)}
              className="accent-teal-500"
            />
            Auto · 15s
          </label>
          <button
            type="button"
            onClick={exportCsv}
            disabled={logs.length === 0}
            className="flex items-center gap-2 px-3 py-2 bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 rounded-2xl text-xs font-black tracking-wide uppercase transition-all disabled:opacity-40 disabled:pointer-events-none"
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 dashboard-grid">
        {statCards.map((c, i) => (
          <div key={i} className="glass-card dashboard-card border-l-4 border-l-teal-500/40">
            <div className="text-xs font-black text-white/55 tracking-wide uppercase mb-2">{c.label}</div>
            <div className={`dashboard-stat-value ${c.color}`}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* Top actions (24h) */}
      {stats && stats.topActions.length > 0 && (
        <div className="glass-card dashboard-card">
          <div className="flex items-center gap-2 mb-2">
            <Filter size={14} className="text-teal-400" />
            <span className="text-xs font-black tracking-wide uppercase text-white/70">
              Top events · last 24 hours
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {stats.topActions.map(a => (
              <button
                key={a.action_type}
                type="button"
                onClick={() => { setActionType(a.action_type); setPage(0); }}
                className={`px-3 py-2 rounded-xl border text-sm font-bold transition-all ${
                  actionType === a.action_type
                    ? 'bg-teal-500 text-teal-950 border-teal-500'
                    : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                }`}
              >
                {prettyAction(a.action_type)} · <span className="opacity-70">{a.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="glass-card dashboard-card space-y-2">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-2">
          <div className="lg:col-span-2 relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => { setSearchTerm(e.target.value); setPage(0); }}
              placeholder="Search action type..."
              className="dashboard-input w-full rounded-xl pl-11 pr-4 py-2 text-base font-semibold"
            />
          </div>
          <DashboardSelect
            value={severity}
            onChange={(v) => { setSeverity(v); setPage(0); }}
            options={SEVERITY_OPTIONS}
            size="lg"
            aria-label="Filter by severity"
          />
          <DashboardSelect
            value={actorRole}
            onChange={(v) => { setActorRole(v); setPage(0); }}
            options={ACTOR_ROLE_OPTIONS}
            size="lg"
            aria-label="Filter by actor role"
          />
          <DashboardSelect
            value={actionType}
            onChange={(v) => { setActionType(v); setPage(0); }}
            options={actionTypeOptions}
            size="lg"
            aria-label="Filter by event type"
          />
          <input
            type="date"
            value={dateFrom}
            onChange={e => { setDateFrom(e.target.value); setPage(0); }}
            className="dashboard-input rounded-xl px-3 py-2 text-base font-semibold"
            title="From date"
          />
          <input
            type="date"
            value={dateTo}
            onChange={e => { setDateTo(e.target.value); setPage(0); }}
            className="dashboard-input rounded-xl px-3 py-2 text-base font-semibold"
            title="To date"
          />
        </div>
        {hasActiveFilter && (
          <div className="flex items-center justify-between">
            <span className="text-xs font-black tracking-wide uppercase text-white/55">
              Filters active · {total} matching events
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1.5 text-xs font-black tracking-wide uppercase text-teal-400 hover:text-teal-300"
            >
              <X size={12} /> Clear
            </button>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-bold uppercase tracking-wide flex items-center gap-2">
          <ShieldAlert size={14} /> {error}
        </div>
      )}

      {/* Table */}
      <div className="glass-card rounded-[28px] overflow-hidden border border-white/10">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-white/5 border-b border-white/5">
                <th className="dashboard-table-head text-xs font-black text-white/55 uppercase tracking-wide">Timestamp</th>
                <th className="dashboard-table-head text-xs font-black text-white/55 uppercase tracking-wide">Severity</th>
                <th className="dashboard-table-head text-xs font-black text-white/55 uppercase tracking-wide">Event</th>
                <th className="dashboard-table-head text-xs font-black text-white/55 uppercase tracking-wide">Actor</th>
                <th className="dashboard-table-head text-xs font-black text-white/55 uppercase tracking-wide">Target</th>
                <th className="dashboard-table-head text-xs font-black text-white/55 uppercase tracking-wide text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-10 h-10 border-4 border-teal-500/30 border-t-teal-500 rounded-full animate-spin" />
                      <span className="text-white/60 font-bold tracking-wide text-sm uppercase">Loading audit trail...</span>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-4 opacity-30">
                      <Info className="w-12 h-12" />
                      <span className="text-base font-bold tracking-wide uppercase">No audit logs match these filters</span>
                    </div>
                  </td>
                </tr>
              ) : (
                logs.map(log => (
                  <React.Fragment key={log.log_id}>
                    <tr
                      className={`hover:bg-white/5 transition-colors cursor-pointer ${expandedLog === log.log_id ? 'bg-white/5' : ''}`}
                      onClick={() => setExpandedLog(expandedLog === log.log_id ? null : log.log_id)}
                    >
                      <td className="px-6 py-5 align-top">
                        <div className="flex items-start gap-2.5">
                          <Clock className="w-4 h-4 text-white/40 mt-0.5" />
                          <span className="text-sm text-white/90 font-medium font-mono leading-snug">
                            {formatDate(log.created_at)}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-5 align-top">
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-black uppercase tracking-wide ${severityClass(log.severity)}`}>
                          <SeverityIcon s={log.severity} />
                          {log.severity}
                        </div>
                      </td>
                      <td className="px-6 py-5 align-top">
                        <div className="text-base font-bold tracking-tight text-white">
                          {prettyAction(log.action_type)}
                        </div>
                        <div className="text-xs text-white/50 font-mono mt-0.5">{log.action_type}</div>
                      </td>
                      <td className="px-6 py-5 align-top">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-white/5 rounded-lg flex items-center justify-center border border-white/5">
                            <UserIcon className="w-4 h-4 text-white/40" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white tracking-tight truncate max-w-[180px]">
                              {log.actor_name || (log.actor_id ? log.actor_id.slice(0, 8) + '…' : 'System')}
                            </div>
                            <div className={`text-xs font-black uppercase tracking-wide ${roleColor(log.actor_role)}`}>
                              {log.actor_role}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-5 align-top">
                        {log.target_type ? (
                          <div className="space-y-0.5">
                            <div className="text-sm font-bold text-white/85">{log.target_type}</div>
                            {log.target_id && (
                              <div className="text-xs text-white/50 font-mono truncate max-w-[180px]">
                                {log.target_id}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-sm text-white/35">—</span>
                        )}
                      </td>
                      <td className="px-6 py-5 align-top text-right">
                        <button className="p-2 hover:bg-white/10 rounded-lg transition-colors">
                          {expandedLog === log.log_id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </td>
                    </tr>
                    {expandedLog === log.log_id && (() => {
                      const hasPayload = isPayloadInteresting(log.details);
                      const summary = hasPayload ? summarizePayload(log.action_type, log.details) : [];
                      const jsonText = hasPayload ? JSON.stringify(log.details, null, 2) : '';
                      const [showRaw, setShowRaw] = [
                        rawJsonOpen === log.log_id,
                        (v: boolean) => setRawJsonOpen(v ? log.log_id : null),
                      ] as const;
                      return (
                        <tr>
                          <td colSpan={6} className="px-6 py-0 bg-black/30">
                            <div className={`py-4 grid gap-3 ${hasPayload ? 'md:grid-cols-2' : 'md:grid-cols-1'}`}>
                              <div className="bg-white/5 rounded-2xl p-5 border border-white/5">
                                <div className="text-xs text-white/50 font-black uppercase tracking-wide mb-3">Context</div>
                                <dl className="space-y-1.5 text-sm font-medium">
                                  <DetailKv label="Actor" value={log.actor_name || '—'} />
                                  <DetailKv label="Email" value={log.actor_email || '—'} />
                                  <DetailKv label="Actor ID" value={log.actor_id || '—'} mono />
                                  <DetailKv label="Role" value={log.actor_role} />
                                  <DetailKv label="IP" value={log.ip_address || '—'} mono />
                                  <DetailKv label="Target" value={log.target_type || '—'} />
                                  <DetailKv label="Target ID" value={log.target_id || '—'} mono />
                                </dl>
                              </div>
                              {hasPayload && (
                                <div className="bg-white/5 rounded-2xl p-5 border border-white/5">
                                  <div className="flex items-center justify-between mb-3">
                                    <div className="text-xs text-white/50 font-black uppercase tracking-wide">Details</div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        onClick={() => setShowRaw(!showRaw)}
                                        className="text-xs text-white/55 hover:text-white/80 underline decoration-dotted underline-offset-2"
                                      >
                                        {showRaw ? 'Hide raw JSON' : 'Show raw JSON'}
                                      </button>
                                      <CopyButton text={jsonText} />
                                    </div>
                                  </div>
                                  {summary.length > 0 ? (
                                    <dl className="space-y-1.5 text-sm font-medium">
                                      {summary.map((s, i) => (
                                        <DetailKv key={i} label={s.label} value={s.value} />
                                      ))}
                                    </dl>
                                  ) : (
                                    <div className="text-sm text-white/50 italic">No human-readable summary available — see raw JSON.</div>
                                  )}
                                  {showRaw && (
                                    <pre className="mt-4 text-sm text-teal-300 font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap break-all bg-black/30 rounded-xl p-3 border border-white/5">
                                      {jsonText}
                                    </pre>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })()}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!isLoading && logs.length > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 px-4 py-3 border-t border-white/5 bg-black/20">
            <div className="text-xs font-black tracking-wide uppercase text-white/55">
              {page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)} of {total}
            </div>
            <div className="flex items-center gap-2">
              <DashboardSelect
                value={String(pageSize)}
                onChange={(v) => { setPageSize(Number(v)); setPage(0); }}
                options={PAGE_SIZE_OPTIONS}
                size="md"
                aria-label="Rows per page"
              />
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage(p => Math.max(0, p - 1))}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-sm font-black tracking-wide uppercase disabled:opacity-30 disabled:pointer-events-none"
              >
                Prev
              </button>
              <span className="text-sm font-bold text-white/75 px-2">
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages - 1}
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-sm font-black tracking-wide uppercase disabled:opacity-30 disabled:pointer-events-none"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailKv({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-xs text-white/50 font-black uppercase tracking-wide pt-0.5">{label}</dt>
      <dd className={`text-right text-white break-all ${mono ? 'font-mono text-sm' : 'font-bold text-sm'}`}>{value}</dd>
    </div>
  );
}
