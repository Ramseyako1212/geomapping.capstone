"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck, Search, Clock, User as UserIcon, Store,
  RefreshCw, Download, X, ShieldAlert, Info,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import {
  ADMIN_BACKGROUND_POLL_MS,
  useVisibilityAwarePoll,
} from "@/lib/useVisibilityAwarePoll";
import DashboardSelect from "@/components/DashboardSelect";

type BookingSource = "appointment" | "walkin";

interface BookingServiceItem {
  service_id?: string;
  service_name: string;
  price?: number;
  duration?: number;
  service_kind?: "main" | "addon";
}

interface BookingRow {
  id: string;
  source: BookingSource;
  customer_name: string;
  customer_contact: string | null;
  shop_id: string;
  shop_name: string;
  shop_address: string | null;
  service_name: string | null;
  service_price: number | null;
  services_list?: BookingServiceItem[];
  multi_service_total_price?: number | null;
  multi_service_total_duration?: number | null;
  status: string;
  scheduled_at: string;
  created_at: string;
  payment_method: string | null;
  points_to_redeem: number;
  plate_number: string | null;
  vehicle_type: string | null;
}

interface BookingStats {
  last24h: Record<string, number>;
  last7d: number;
  byStatus: Record<string, number>;
  total: number;
  shops: { shop_id: string; shop_name: string }[];
}

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200].map((n) => ({
  value: String(n),
  label: `${n}/page`,
}));

const APPOINTMENT_STATUSES = [
  { value: "", label: "All statuses" },
  { value: "booked", label: "Booked" },
  { value: "confirmed", label: "Confirmed" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "no_show", label: "No-show" },
];

const WALKIN_STATUSES = [
  { value: "", label: "All statuses" },
  { value: "waiting", label: "Waiting" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "no_show", label: "No-show" },
];

const SOURCE_OPTIONS = [
  { value: "appointment", label: "Appointments" },
  { value: "walkin", label: "Walk-ins" },
];

const statusClass = (s: string) => {
  if (s === "completed") return "text-green-400 bg-green-500/10 border-green-500/30";
  if (s === "cancelled") return "text-white/50 bg-white/5 border-white/15";
  if (s === "no_show") return "text-red-400 bg-red-500/10 border-red-500/30";
  if (s === "in_progress") return "text-amber-400 bg-amber-500/10 border-amber-500/30";
  if (s === "confirmed" || s === "waiting") return "text-teal-400 bg-teal-500/10 border-teal-500/30";
  return "text-blue-400 bg-blue-500/10 border-blue-500/30";
};

const prettyStatus = (s: string) =>
  s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const formatDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function BookingLogsPanel({ embedded = false }: { embedded?: boolean }) {
  const { token } = useAuth();
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [stats, setStats] = useState<BookingStats | null>(null);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [source, setSource] = useState<BookingSource>("appointment");
  const [searchTerm, setSearchTerm] = useState("");
  const [status, setStatus] = useState("");
  const [shopId, setShopId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const fetchRows = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", String(pageSize));
      params.set("offset", String(page * pageSize));
      params.set("source", source);
      if (searchTerm.trim()) params.set("q", searchTerm.trim());
      if (status) params.set("status", status);
      if (shopId) params.set("shop_id", shopId);
      if (dateFrom) params.set("date_from", new Date(dateFrom).toISOString());
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        params.set("date_to", end.toISOString());
      }

      const res = await apiFetch(`/admin/bookings?${params.toString()}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(typeof data.error === "string" ? data.error : `Server error (${res.status})`);
        return;
      }
      setRows(data.data || []);
      setTotal(data.total || 0);
    } catch (err) {
      console.error("Fetch bookings error:", err);
      setError("Network error while loading bookings.");
    } finally {
      setIsLoading(false);
    }
  }, [token, pageSize, page, source, searchTerm, status, shopId, dateFrom, dateTo]);

  const fetchStats = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch(`/admin/bookings/stats?source=${source}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setStats(data.stats);
    } catch (err) {
      console.error("Fetch booking stats error:", err);
    }
  }, [token, source]);

  useEffect(() => {
    setIsLoading(true);
    void fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  const poll = useCallback(() => {
    void fetchRows();
    void fetchStats();
  }, [fetchRows, fetchStats]);

  useVisibilityAwarePoll(poll, ADMIN_BACKGROUND_POLL_MS, autoRefresh);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilter = !!(searchTerm || status || shopId || dateFrom || dateTo);

  const clearFilters = () => {
    setSearchTerm("");
    setStatus("");
    setShopId("");
    setDateFrom("");
    setDateTo("");
    setPage(0);
  };

  const exportCsv = () => {
    if (rows.length === 0) return;
    const header = [
      "source", "status", "customer", "contact", "shop", "service", "addons", "total_price",
      "scheduled_at", "created_at", "payment_method", "points", "plate",
    ];
    const csvRows = rows.map((r) => {
      const addons = (r.services_list ?? [])
        .filter((s, idx) => s.service_kind === "addon" || (idx > 0 && s.service_kind !== "main"))
        .map((s) => s.service_name)
        .join("; ");
      const totalPrice = r.multi_service_total_price ?? r.service_price ?? "";
      return [
        r.source, r.status, r.customer_name, r.customer_contact ?? "",
        r.shop_name, r.service_name ?? "", addons, totalPrice,
        r.scheduled_at, r.created_at, r.payment_method ?? "",
        r.points_to_redeem ?? 0, r.plate_number ?? "",
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",");
    });
    const csv = [header.join(","), ...csvRows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `booking-logs-${source}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shopOptions = useMemo(
    () => [
      { value: "", label: "All shops" },
      ...(stats?.shops ?? []).map((s) => ({ value: s.shop_id, label: s.shop_name })),
    ],
    [stats?.shops]
  );

  const statusOptions = source === "walkin" ? WALKIN_STATUSES : APPOINTMENT_STATUSES;

  const statCards = useMemo(() => {
    const s = stats?.last24h ?? { total: 0 };
    if (source === "walkin") {
      return [
        { label: "WALK-INS · 24H", value: s.total ?? 0, color: "text-white" },
        { label: "WAITING", value: s.waiting ?? 0, color: "text-teal-400" },
        { label: "IN PROGRESS", value: s.in_progress ?? 0, color: "text-amber-400" },
        { label: "COMPLETED", value: s.completed ?? 0, color: "text-green-400" },
      ];
    }
    return [
      { label: "BOOKINGS · 24H", value: s.total ?? 0, color: "text-white" },
      { label: "IN PROGRESS", value: s.in_progress ?? 0, color: "text-amber-400" },
      { label: "COMPLETED", value: s.completed ?? 0, color: "text-green-400" },
      { label: "CANCELLED / NO-SHOW", value: (s.cancelled ?? 0) + (s.no_show ?? 0), color: "text-red-400" },
    ];
  }, [stats, source]);

  return (
    <div className={embedded ? "space-y-4 animate-in fade-in duration-300" : "dashboard-page animate-in fade-in duration-500"}>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 dashboard-page-header">
        {!embedded && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <CalendarCheck size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Live Booking Log</span>
          </div>
          <h1 className="dashboard-title flex items-center gap-4">
            <CalendarCheck className="w-10 h-10 text-teal-400" />
            Booking Logs
          </h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            Appointments · Walk-ins · Customer · Shop · Status
          </p>
        </div>
        )}

        <div className={`flex flex-wrap items-center gap-2 ${embedded ? "ml-auto" : ""}`}>
          <button
            type="button"
            onClick={() => { void fetchRows(); void fetchStats(); }}
            className="flex items-center gap-2 px-3 py-2 bg-white/5 hover:bg-white/10 rounded-2xl text-[10px] font-black tracking-widest uppercase transition-all"
          >
            <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
            Refresh
          </button>
          <label className="flex items-center gap-2 px-3 py-2 bg-white/5 rounded-2xl text-[10px] font-black tracking-widest uppercase cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-teal-500"
            />
            Auto · 15s
          </label>
          <button
            type="button"
            onClick={exportCsv}
            disabled={rows.length === 0}
            className="flex items-center gap-2 px-3 py-2 bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 rounded-2xl text-[10px] font-black tracking-widest uppercase transition-all disabled:opacity-40 disabled:pointer-events-none"
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 dashboard-grid">
        {statCards.map((c, i) => (
          <div key={i} className="glass-card dashboard-card border-l-4 border-l-teal-500/40">
            <div className="text-[10px] font-black text-white/40 tracking-[0.2em] uppercase mb-2">{c.label}</div>
            <div className={`dashboard-stat-value ${c.color}`}>{c.value}</div>
          </div>
        ))}
      </div>

      {stats && (
        <div className="glass-card dashboard-card">
          <div className="text-[10px] font-black tracking-[0.2em] uppercase text-white/60 mb-3">
            All-time · {stats.total} records · {stats.last7d} in last 7 days
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(stats.byStatus).map(([key, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => { setStatus(status === key ? "" : key); setPage(0); }}
                className={`px-3 py-2 rounded-xl border text-[11px] font-bold transition-all ${
                  status === key
                    ? "bg-teal-500 text-teal-950 border-teal-500"
                    : "bg-white/5 border-white/10 text-white/70 hover:bg-white/10"
                }`}
              >
                {prettyStatus(key)} · <span className="opacity-70">{count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="glass-card dashboard-card space-y-2">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-2">
          <div className="lg:col-span-2 relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setPage(0); }}
              placeholder="Search customer or shop…"
              className="dashboard-input w-full rounded-xl pl-11 pr-4 py-2 text-sm font-bold"
            />
          </div>
          <DashboardSelect
            value={source}
            onChange={(v) => { setSource(v as BookingSource); setStatus(""); setPage(0); }}
            options={SOURCE_OPTIONS}
            aria-label="Appointments or walk-ins"
          />
          <DashboardSelect
            value={status}
            onChange={(v) => { setStatus(v); setPage(0); }}
            options={statusOptions}
            aria-label="Filter by status"
          />
          <DashboardSelect
            value={shopId}
            onChange={(v) => { setShopId(v); setPage(0); }}
            options={shopOptions}
            aria-label="Filter by shop"
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => { setDateFrom(e.target.value); setPage(0); }}
            className="dashboard-input rounded-xl px-3 py-2 text-sm font-bold"
            title="From date"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => { setDateTo(e.target.value); setPage(0); }}
            className="dashboard-input rounded-xl px-3 py-2 text-sm font-bold"
            title="To date"
          />
        </div>
        {hasActiveFilter && (
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black tracking-widest uppercase text-white/40">
              Filters active · {total} matching
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1.5 text-[10px] font-black tracking-widest uppercase text-teal-400 hover:text-teal-300"
            >
              <X size={12} /> Clear
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-widest flex items-center gap-2">
          <ShieldAlert size={14} /> {error}
        </div>
      )}

      <div className="glass-card rounded-[28px] overflow-hidden border border-white/10">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="bg-white/5 border-b border-white/5">
                <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">When</th>
                <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Status</th>
                <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Customer</th>
                <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Shop</th>
                <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Service</th>
                <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-10 h-10 border-4 border-teal-500/30 border-t-teal-500 rounded-full animate-spin" />
                      <span className="text-white/40 font-bold tracking-widest text-xs uppercase">Loading booking log…</span>
                    </div>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-4 opacity-30">
                      <Info className="w-12 h-12" />
                      <span className="text-sm font-bold tracking-widest uppercase">No bookings match these filters</span>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={`${row.source}-${row.id}`} className="hover:bg-white/5 transition-colors">
                    <td className="px-6 py-5 align-top">
                      <div className="flex items-start gap-2.5">
                        <Clock className="w-3.5 h-3.5 text-white/20 mt-0.5" />
                        <div>
                          <div className="text-[12px] text-white/80 font-medium font-mono">
                            {formatDate(row.scheduled_at)}
                          </div>
                          {row.source === "appointment" && row.created_at !== row.scheduled_at && (
                            <div className="text-[9px] text-white/30 mt-0.5">
                              Booked {formatDate(row.created_at)}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5 align-top">
                      <div className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest ${statusClass(row.status)}`}>
                        {prettyStatus(row.status)}
                      </div>
                    </td>
                    <td className="px-6 py-5 align-top">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-white/5 rounded-lg flex items-center justify-center border border-white/5">
                          <UserIcon className="w-4 h-4 text-white/40" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[12px] font-bold text-white/80 truncate max-w-[180px]">
                            {row.customer_name}
                          </div>
                          <div className="text-[9px] text-white/30 truncate max-w-[180px]">
                            {row.plate_number || row.customer_contact || "—"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5 align-top">
                      <div className="flex items-start gap-2">
                        <Store className="w-3.5 h-3.5 text-white/20 mt-0.5" />
                        <div>
                          <div className="text-[12px] font-bold text-white/80">{row.shop_name}</div>
                          {row.shop_address && (
                            <div className="text-[9px] text-white/30 truncate max-w-[200px]">{row.shop_address}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5 align-top">
                      <div className="text-[12px] font-bold text-white/80">{row.service_name || "—"}</div>
                      {(() => {
                        const addons = (row.services_list ?? []).filter(
                          (s, idx) => s.service_kind === "addon" || (idx > 0 && s.service_kind !== "main")
                        );
                        if (addons.length === 0) return null;
                        return (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {addons.map((addon, idx) => (
                              <span
                                key={`${addon.service_id ?? addon.service_name}-${idx}`}
                                className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-400/25 text-[9px] font-semibold text-teal-300"
                              >
                                + {addon.service_name}
                                {addon.price != null ? ` (₱${Number(addon.price).toLocaleString()})` : ""}
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                      <div className="text-[9px] text-white/30 mt-0.5">
                        {row.service_price != null ? `₱${Number(row.service_price).toLocaleString()}` : ""}
                        {row.points_to_redeem > 0 ? ` · ${row.points_to_redeem} pts` : ""}
                        {row.payment_method ? ` · ${row.payment_method}` : ""}
                      </div>
                    </td>
                    <td className="px-6 py-5 align-top">
                      <div className="text-[9px] font-black uppercase tracking-widest text-white/40">
                        {row.source === "walkin" ? "Walk-in" : "Appointment"}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {!isLoading && rows.length > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 px-4 py-3 border-t border-white/5 bg-black/20">
            <div className="text-[10px] font-black tracking-widest uppercase text-white/40">
              {page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)} of {total}
            </div>
            <div className="flex items-center gap-2">
              <DashboardSelect
                value={String(pageSize)}
                onChange={(v) => { setPageSize(Number(v)); setPage(0); }}
                options={PAGE_SIZE_OPTIONS}
                size="sm"
                aria-label="Rows per page"
              />
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-[11px] font-black tracking-widest uppercase disabled:opacity-30 disabled:pointer-events-none"
              >
                Prev
              </button>
              <span className="text-[11px] font-bold text-white/60 px-2">
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-[11px] font-black tracking-widest uppercase disabled:opacity-30 disabled:pointer-events-none"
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
