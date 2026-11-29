"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShieldCheck, CheckCircle2, XCircle, MapPin, Loader2, AlertCircle,
  AlertTriangle, Activity, Car, ExternalLink, FileText,
  Image as ImageIcon, History as HistoryIcon, Search, Calendar,
  ChevronDown, ChevronUp, RefreshCw, User as UserIcon, Eye, Undo2
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import DashboardSelect from "@/components/DashboardSelect";
import PinnedLocationMap from "@/components/PinnedLocationMap";
import {
  getOwnerShopZoneName,
  isOwnerShopLocationAllowed,
  OWNER_SHOP_GEOFENCE_ERROR,
} from "@/lib/shop-geofence";

const HISTORY_STATUS_OPTIONS = [
  { value: "all", label: "All decisions" },
  { value: "approved", label: "Approved only" },
  { value: "rejected", label: "Rejected only" },
];

const HISTORY_PAGE_SIZE_OPTIONS = [25, 50, 100].map((n) => ({
  value: String(n),
  label: `${n}/page`,
}));

const REJECTION_FIELD_OPTIONS = [
  { code: "shop_name", label: "Shop name is invalid", fix: "Enter a valid shop name." },
  { code: "shop_address", label: "Shop address is incomplete/invalid", fix: "Correct the shop address so it can be verified." },
  { code: "latitude_longitude", label: "Map coordinates are wrong", fix: "Update the map pin to the real shop location." },
  { code: "business_permit_url", label: "Business permit is missing/unclear", fix: "Upload a clear photo of the business permit." },
  { code: "personal_id_front_url", label: "ID front image is missing/unclear", fix: "Upload a clear photo of the ID front." },
  { code: "personal_id_back_url", label: "ID back image is missing/unclear", fix: "Upload a clear photo of the ID back." },
  { code: "shop_photo_url", label: "Shop photo is missing/unclear", fix: "Upload a clear photo of the shop." },
  { code: "contact_number", label: "Contact number is invalid", fix: "Provide a valid contact number." },
  { code: "other", label: "Other issue", fix: "Review the admin note and correct the remaining details." },
] as const;

type RejectionRecord = {
  id: string;
  rejection_date: string;
  rejection_reason: string;
  notes?: string;
  shop_name?: string;
  reviewed_by_name?: string | null;
  source?: string;
};

type ApprovalItem = {
  pending_id: string;
  status: string;
  review_notes: string | null;
  submitted_at: string;
  rejection_count?: number;
  rejections?: RejectionRecord[];
  owner: {
    owner_id: string | null;
    user_id: string | null;
    full_name: string;
    contact_number: string | null;
    email: string | null;
    rejection_count?: number;
    rejections?: RejectionRecord[];
  };
  shop: {
    shop_name: string;
    shop_address: string;
    contact_number: string;
    latitude: number;
    longitude: number;
    business_permit_url: string | null;
    personal_id_type: string | null;
    personal_id_front_url: string | null;
    personal_id_back_url: string | null;
    shop_photo_url: string | null;
  };
};

type HistoryItem = ApprovalItem & {
  decided_at: string | null;
  decided_by: { user_id: string; full_name: string | null; email: string | null } | null;
};

type ApprovalPayload = {
  success: boolean;
  stats: {
    total_pending: number;
    approved_today: number;
    rejected_total: number;
    approved_total: number;
    live_shops: number;
  };
  approvals: ApprovalItem[];
};

type HistoryPayload = {
  success: boolean;
  total: number;
  limit: number;
  offset: number;
  stats: { page_approved: number; page_rejected: number };
  items: HistoryItem[];
};

const formatDate = (iso: string | null) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
};

const getErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;

const formatRejectionReason = (raw: any): string => {
  if (!raw) return "No reason specified";
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (parsed.message) return parsed.message;
        if (Array.isArray(parsed.required_fixes) && parsed.required_fixes.length > 0) {
          return parsed.required_fixes.join("; ");
        }
        if (Array.isArray(parsed.fields) && parsed.fields.length > 0) {
          return `Flagged items: ${parsed.fields.join(", ")}`;
        }
      }
    } catch {
      return raw;
    }
    return raw;
  }
  return String(raw);
};

export default function ApprovalsPage() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<"pending" | "rejections" | "history">("pending");
  const [expandedCardRejections, setExpandedCardRejections] = useState<Record<string, boolean>>({});

  const toggleCardRejections = (pendingId: string) => {
    setExpandedCardRejections((prev) => ({
      ...prev,
      [pendingId]: !prev[pendingId],
    }));
  };

  // Pending tab
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<ApprovalPayload | null>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<ApprovalItem | null>(null);
  const [approveTarget, setApproveTarget] = useState<ApprovalItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApprovalItem | null>(null);
  const [reviewKind, setReviewKind] = useState<"return" | "reject">("reject");
  const [rejectFields, setRejectFields] = useState<string[]>([]);
  const [rejectNote, setRejectNote] = useState("");

  // History tab
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryPayload | null>(null);
  const [historyStatus, setHistoryStatus] = useState<"all" | "approved" | "rejected">("all");
  const [historySearch, setHistorySearch] = useState("");
  const [historyDateFrom, setHistoryDateFrom] = useState("");
  const [historyDateTo, setHistoryDateTo] = useState("");
  const [historyPage, setHistoryPage] = useState(0);
  const [historyPageSize, setHistoryPageSize] = useState(25);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [rejectionSearch, setRejectionSearch] = useState("");
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const fetchApprovals = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiFetch("/admin/approvals?status=all", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Couldn't load approvals");
      setPayload(data);
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Couldn't load approvals"));
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  const fetchHistory = useCallback(async () => {
    if (!token) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const params = new URLSearchParams();
      params.set("status", historyStatus);
      params.set("limit", String(historyPageSize));
      params.set("offset", String(historyPage * historyPageSize));
      if (historySearch.trim()) params.set("q", historySearch.trim());
      if (historyDateFrom) params.set("date_from", new Date(historyDateFrom).toISOString());
      if (historyDateTo) {
        const end = new Date(historyDateTo);
        end.setHours(23, 59, 59, 999);
        params.set("date_to", end.toISOString());
      }
      const response = await apiFetch(`/admin/approvals/history?${params.toString()}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "History sync failed");
      setHistory(data);
    } catch (err: unknown) {
      setHistoryError(getErrorMessage(err, "Failed to load history"));
    } finally {
      setHistoryLoading(false);
    }
  }, [token, historyStatus, historySearch, historyDateFrom, historyDateTo, historyPage, historyPageSize]);

  useEffect(() => { fetchApprovals(); }, [fetchApprovals]);
  useEffect(() => {
    if (activeTab === "history" || activeTab === "rejections") {
      void fetchHistory();
    }
  }, [activeTab, fetchHistory]);

  const pendingApprovals = useMemo(
    () => (payload?.approvals || []).filter(item => item.status === "pending"),
    [payload]
  );

  const openApproveConfirm = (item: ApprovalItem) => {
    if (!isOwnerShopLocationAllowed(Number(item.shop.latitude), Number(item.shop.longitude))) {
      setError(OWNER_SHOP_GEOFENCE_ERROR);
      return;
    }
    setError(null);
    setApproveTarget(item);
  };

  const applyDecision = (item: ApprovalItem, decision: "accept" | "return" | "reject") => {
    setDetailsTarget(null);
    if (decision === "accept") {
      openApproveConfirm(item);
      return;
    }
    setReviewKind(decision);
    setRejectTarget(item);
    setRejectFields([]);
    setRejectNote("");
  };

  const closeApproveModal = () => {
    if (isMutating) return;
    setApproveTarget(null);
  };

  const closeRejectModal = () => {
    if (isMutating) return;
    setRejectTarget(null);
    setRejectFields([]);
    setRejectNote("");
  };

  const submitApprove = async () => {
    if (!approveTarget) return;
    try {
      setIsMutating(true);
      setError(null);
      const response = await apiFetch(`/admin/approvals/${approveTarget.pending_id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ review_notes: "Approved by admin" }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({} as { error?: string }));
        throw new Error(body?.error || "Approve request failed");
      }
      setApproveTarget(null);
      await fetchApprovals();
      if (activeTab === "history") void fetchHistory();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Approve request failed"));
    } finally {
      setIsMutating(false);
    }
  };

  const toggleRejectField = (code: string) => {
    setRejectFields(prev => prev.includes(code) ? prev.filter(v => v !== code) : [...prev, code]);
  };

  const submitReviewDecision = async () => {
    if (!rejectTarget) return;
    if (rejectFields.length === 0 && !rejectNote.trim()) {
      setError(reviewKind === "return"
        ? "Please select at least one return reason or enter a note."
        : "Please select at least one rejection reason or enter a rejection reason.");
      return;
    }
    try {
      setIsMutating(true);
      setError(null);
      const fieldFixes: string[] = [];
      for (const code of rejectFields) {
        const match = REJECTION_FIELD_OPTIONS.find((opt) => opt.code === code);
        if (match?.fix) {
          fieldFixes.push(match.fix);
        }
      }
      const requiredFixes = [...fieldFixes];
      const endpoint = reviewKind === "return" ? "return" : "reject";
      const response = await apiFetch(`/admin/approvals/${rejectTarget.pending_id}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          review_notes: {
            fields: rejectFields,
            message: rejectNote.trim() || null,
            required_fixes: requiredFixes,
          },
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error || (reviewKind === "return" ? "Return request failed" : "Reject request failed"));
      }
      const targetShopName = rejectTarget.shop.shop_name;
      setRejectTarget(null);
      setRejectFields([]);
      setRejectNote("");
      setActionFeedback(
        reviewKind === "return"
          ? `Application for "${targetShopName}" was returned to the owner for corrections.`
          : `Application for "${targetShopName}" was rejected. It is permanently retained in the system Rejections & Reviews archive.`
      );
      await fetchApprovals();
      if (activeTab === "history" || activeTab === "rejections") void fetchHistory();
    } catch (err: unknown) {
      setError(getErrorMessage(err, reviewKind === "return" ? "Return request failed" : "Reject request failed"));
    } finally {
      setIsMutating(false);
    }
  };

  const statsMatrix = [
    { label: "PENDING SHOPS", value: payload?.stats.total_pending ?? 0, icon: Activity, color: "text-teal-400", badge: "LIVE" },
    { label: "APPROVED TODAY", value: payload?.stats.approved_today ?? 0, icon: ShieldCheck, color: "text-white", badge: "TODAY" },
    { label: "REJECTED TOTAL", value: payload?.stats.rejected_total ?? 0, icon: XCircle, color: "text-red-400", badge: "ALL TIME" },
    {
      label: "LIVE ON MAP",
      value: payload?.stats.live_shops ?? 0,
      icon: Car,
      color: "text-green-400",
      badge: "ACTIVE",
    },
  ];

  const totalHistoryPages = history ? Math.max(1, Math.ceil(history.total / historyPageSize)) : 1;

  const repeatRejectionApprovals = useMemo(() => {
    return (pendingApprovals || []).filter(
      (a) => (a.rejection_count ?? a.owner.rejection_count ?? 0) > 0
    );
  }, [pendingApprovals]);

  const allRejectedApplications = useMemo(() => {
    const map = new Map<string, ApprovalItem>();

    // 1. From payload approvals (direct rejected registrations from pending_shop_registrations)
    for (const a of payload?.approvals || []) {
      if (a.status === "rejected") {
        map.set(a.pending_id, a);
      }
    }

    // 2. From history items (status=rejected)
    for (const h of history?.items || []) {
      if (h.status === "rejected") {
        if (!map.has(h.pending_id)) {
          map.set(h.pending_id, h);
        }
      }
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      const dateA = (a as any).decided_at || a.submitted_at;
      const dateB = (b as any).decided_at || b.submitted_at;
      return new Date(dateB).getTime() - new Date(dateA).getTime();
    });
    return list;
  }, [payload, history]);

  const filteredRejectedApplications = useMemo(() => {
    if (!rejectionSearch.trim()) return allRejectedApplications;
    const q = rejectionSearch.toLowerCase().trim();
    return allRejectedApplications.filter((item) => {
      const matchShop = item.shop?.shop_name?.toLowerCase().includes(q);
      const matchOwner = item.owner?.full_name?.toLowerCase().includes(q);
      const matchEmail = item.owner?.email?.toLowerCase().includes(q);
      const matchId = item.pending_id?.toLowerCase().includes(q);
      return matchShop || matchOwner || matchEmail || matchId;
    });
  }, [allRejectedApplications, rejectionSearch]);

  const clearHistoryFilters = () => {
    setHistoryStatus("all");
    setHistorySearch("");
    setHistoryDateFrom("");
    setHistoryDateTo("");
    setHistoryPage(0);
  };

  return (
    <div className="dashboard-page animate-in">
      {/* Page Heading */}
      <div className="flex items-end justify-between dashboard-page-header">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <ShieldCheck size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Shop approval review</span>
          </div>
          <h1 className="dashboard-title">Carwash Shops</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            Review & approve carwash shop registrations
          </p>
        </div>
      </div>

      {actionFeedback && (
        <div className="p-4 rounded-xl bg-slate-900 border border-teal-500/30 text-teal-300 text-xs flex items-center justify-between gap-3 shadow-lg animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-teal-400 shrink-0" />
            <span className="font-medium">{actionFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-slate-400 hover:text-white text-xs font-bold px-2 py-1 transition-colors"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("pending")}
          className={`px-5 py-3 -mb-px border-b-2 text-[11px] font-extrabold tracking-[0.18em] uppercase transition-all rounded-t-xl focus:outline-none ${
            activeTab === "pending"
              ? "border-teal-600 text-teal-800 bg-teal-50/70"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Activity size={14} className={activeTab === "pending" ? "text-teal-600" : "text-slate-400"} />
            Pending Queue
            {pendingApprovals.length > 0 && (
              <span className="ml-1 px-2 py-0.5 rounded-full bg-teal-600 text-white text-[10px] font-bold">
                {pendingApprovals.length}
              </span>
            )}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("rejections")}
          className={`px-5 py-3 -mb-px border-b-2 text-[11px] font-extrabold tracking-[0.18em] uppercase transition-all rounded-t-xl focus:outline-none ${
            activeTab === "rejections"
              ? "border-teal-600 text-teal-800 bg-teal-50/70"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <XCircle size={14} className={activeTab === "rejections" ? "text-teal-600" : "text-slate-400"} />
            Rejections & Reviews
            {(allRejectedApplications.length > 0 || repeatRejectionApprovals.length > 0) && (
              <span className="ml-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {allRejectedApplications.length > 0 ? allRejectedApplications.length : repeatRejectionApprovals.length}
              </span>
            )}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`px-5 py-3 -mb-px border-b-2 text-[11px] font-extrabold tracking-[0.18em] uppercase transition-all rounded-t-xl focus:outline-none ${
            activeTab === "history"
              ? "border-teal-600 text-teal-800 bg-teal-50/70"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <HistoryIcon size={14} className={activeTab === "history" ? "text-teal-600" : "text-slate-400"} />
            Decision History
          </span>
        </button>
      </div>

      {/* PENDING TAB */}
      {activeTab === "pending" && (
        <>
          {error && (
            <div className="glass-card bg-red-500/10 border-red-500/20 p-6 flex items-center gap-4 text-red-400">
              <AlertCircle size={24} />
              <div className="text-sm font-bold uppercase tracking-widest">{error}</div>
            </div>
          )}

          {/* Stats Cluster */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2 dashboard-grid">
            {statsMatrix.map((stat, i) => (
              <div key={i} className="glass-card dashboard-card group hover:bg-white/5 transition-all">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center">
                    <stat.icon className={`w-6 h-6 ${stat.color}`} />
                  </div>
                  <span className="text-[9px] font-black text-white/20 tracking-widest uppercase">{stat.badge}</span>
                </div>
                <div className="dashboard-stat-value mb-1 leading-none">{stat.value}</div>
                <div className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Main Approval Queue */}
          <div className="space-y-4">
            <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">
              Shops waiting for approval
            </h2>

            <div className="glass-card overflow-hidden">
              {isLoading ? (
                <div className="dashboard-empty">
                  <Loader2 className="w-12 h-12 animate-spin text-teal-500" />
                  <span className="text-[10px] font-black tracking-[0.3em] uppercase opacity-40">Loading…</span>
                </div>
              ) : pendingApprovals.length === 0 ? (
                <div className="dashboard-empty text-center space-y-4 opacity-40">
                  <CheckCircle2 size={64} className="mx-auto text-teal-500/50" />
                  <div className="text-[10px] font-black tracking-[0.4em] uppercase">Nothing pending — you&apos;re all caught up</div>
                </div>
              ) : (
                <div className="divide-y divide-white/5">
                  {pendingApprovals.map((req) => {
                    const insideZone = isOwnerShopLocationAllowed(
                      Number(req.shop.latitude),
                      Number(req.shop.longitude)
                    );
                    const zoneName = getOwnerShopZoneName(
                      Number(req.shop.latitude),
                      Number(req.shop.longitude)
                    );
                    const docCount = [
                      req.shop.shop_photo_url,
                      req.shop.business_permit_url,
                      req.shop.personal_id_front_url,
                      req.shop.personal_id_back_url,
                    ].filter(Boolean).length;

                    return (
                    <div key={req.pending_id} className="p-4 sm:p-5 hover:bg-white/[0.03] transition-all group">
                      <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-2xl sm:text-3xl font-black italic tracking-tighter uppercase group-hover:text-teal-400 transition-colors truncate">
                              {req.shop.shop_name}
                            </h3>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <span className="px-3 py-1 bg-white/5 border border-white/5 rounded-lg text-[9px] font-black tracking-widest uppercase">
                                ID: {req.pending_id.substring(0, 8)}
                              </span>
                              <span className="px-3 py-1 bg-teal-500 text-white rounded-lg text-[9px] font-black tracking-widest uppercase">
                                {req.owner.full_name}
                              </span>
                              {insideZone ? (
                                <span className="px-3 py-1 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 rounded-lg text-[9px] font-black tracking-widest uppercase">
                                  Inside{zoneName ? `: ${zoneName}` : " service area"}
                                </span>
                              ) : (
                                <span className="px-3 py-1 bg-red-500/20 border border-red-400/40 text-red-300 rounded-lg text-[9px] font-black tracking-widest uppercase">
                                  Outside service area
                                </span>
                              )}
                              {(() => {
                                const rejCount = req.rejection_count ?? req.owner.rejection_count ?? 0;
                                return (
                                  <span className={`px-3 py-1 rounded-lg text-[9px] font-black tracking-widest uppercase border ${
                                    rejCount > 0
                                      ? "bg-red-500/20 border-red-400/40 text-red-300"
                                      : "bg-white/5 border-white/10 text-white/40"
                                  }`}>
                                    {rejCount > 0
                                      ? `Prior Rejections: ${rejCount} / 3 (Attempt ${rejCount + 1} of 3)`
                                      : "First-Time Application (Attempt 1 of 3)"}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                          <div className="shrink-0 text-left sm:text-right">
                            <div className="text-[9px] font-black text-white/25 uppercase tracking-widest">Submitted</div>
                            <div className="text-[11px] font-bold text-white/55 font-mono mt-1">
                              {formatDate(req.submitted_at)}
                            </div>
                          </div>
                        </div>

                        {!insideZone && (
                          <p className="text-xs text-red-300/90 leading-relaxed rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2">
                            Warning: coordinates are outside Bacolod City / Negros Occidental 3rd District.
                            Approval is blocked until the owner updates the location.
                          </p>
                        )}

                        {/* Dedicated Rejection & Approval Review Record UI */}
                        {(() => {
                          const rejCount = req.rejection_count ?? req.owner.rejection_count ?? 0;
                          const rejections = req.rejections || req.owner.rejections || [];
                          const isExpanded = !!expandedCardRejections[req.pending_id];

                          return (
                            <div className={`rounded-xl border p-3.5 space-y-2.5 transition-all ${
                              rejCount > 0
                                ? "bg-red-500/[0.08] border-red-500/30"
                                : "bg-slate-900/50 border-slate-800"
                            }`}>
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                                <div className="flex items-center gap-2.5">
                                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                    rejCount > 0 ? "bg-red-500/20 text-red-400" : "bg-emerald-500/20 text-emerald-400"
                                  }`}>
                                    {rejCount > 0 ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-200">
                                      {rejCount > 0 ? "Prior Rejection Audit Record" : "First-Time Applicant Record"}
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      {rejCount > 0 ? (
                                        <span className="text-red-300 font-semibold">
                                          Owner has {rejCount} recorded rejection{rejCount === 1 ? "" : "s"} on past applications
                                        </span>
                                      ) : (
                                        <span className="text-emerald-300/90 font-medium">
                                          Clean record — 0 previous rejections or return notices
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 self-start sm:self-auto">
                                  <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                                    rejCount > 0
                                      ? "bg-red-500/20 border-red-500/40 text-red-300"
                                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                                  }`}>
                                    Total Rejections: {rejCount}
                                  </span>
                                  {rejections.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleCardRejections(req.pending_id)}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold uppercase tracking-wider transition-colors border border-slate-700"
                                    >
                                      <span>{isExpanded ? "Hide History" : `Inspect History (${rejections.length})`}</span>
                                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Expandable Rejection Timeline on Card */}
                              {isExpanded && rejections.length > 0 && (
                                <div className="pt-2.5 border-t border-slate-800/80 space-y-2 animate-in fade-in duration-200">
                                  <div className="text-[9px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-between">
                                    <span>Historical Rejection Timeline:</span>
                                    <span>{rejections.length} record{rejections.length === 1 ? "" : "s"} on file</span>
                                  </div>
                                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                                    {rejections.map((rej, i) => (
                                      <div key={rej.id || i} className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1.5 text-xs">
                                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                                          <span className="font-mono text-red-400 font-bold">{formatDate(rej.rejection_date)}</span>
                                          <span>Reviewed by: {rej.reviewed_by_name || "Admin"}</span>
                                        </div>
                                        {rej.shop_name && (
                                          <div className="text-[11px] font-bold text-slate-200">
                                            Shop: <span className="text-teal-300">{rej.shop_name}</span>
                                          </div>
                                        )}
                                        <div className="text-slate-300 text-[11px] bg-slate-900/90 p-2.5 rounded border border-slate-800/80 leading-relaxed">
                                          <span className="text-red-400 font-bold text-[9px] uppercase tracking-wider block mb-0.5">Rejection Reason / Flagged Items:</span>
                                          {rej.rejection_reason || rej.notes || "No reason specified"}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5 space-y-1.5 min-w-0">
                            <div className="text-[9px] font-black text-white/25 uppercase tracking-widest">Contact</div>
                            <div className="text-sm font-bold text-white/85 break-all">{req.owner.email || "—"}</div>
                            <div className="text-[10px] font-black text-teal-400/70 uppercase tracking-wide">
                              {req.owner.contact_number || req.shop.contact_number || "—"}
                            </div>
                          </div>

                          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5 space-y-1.5 min-w-0">
                            <div className="text-[9px] font-black text-white/25 uppercase tracking-widest">Location</div>
                            <div className="text-sm font-bold text-white/85 line-clamp-2">{req.shop.shop_address}</div>
                            <a
                              href={`https://www.google.com/maps?q=${req.shop.latitude},${req.shop.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 text-[10px] font-black text-teal-400 hover:text-teal-300 transition-colors uppercase tracking-widest"
                            >
                              <MapPin size={12} />
                              Open map
                              <ExternalLink size={10} />
                            </a>
                          </div>

                          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5 space-y-1.5 min-w-0">
                            <div className="text-[9px] font-black text-white/25 uppercase tracking-widest">Documents</div>
                            <div className="text-sm font-bold text-white/85">{docCount}/4 uploaded</div>
                            <div className="text-[10px] text-white/40 font-medium">
                              {req.shop.personal_id_type || "ID"} · permit · shop photo
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setDetailsTarget(req)}
                            className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-teal-400/35 bg-teal-500/10 px-2.5 text-[8px] font-black uppercase tracking-[0.14em] text-teal-200 transition-all hover:bg-teal-500/20 hover:border-teal-300/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/40"
                          >
                            <Eye size={11} className="shrink-0 opacity-90" />
                            <span>View</span>
                            <span className="rounded bg-black/25 px-1 py-0.5 text-[7px] font-bold tracking-wider text-teal-300/90">
                              {docCount}/4
                            </span>
                          </button>

                          <DecisionActions
                            className="w-auto"
                            disabled={isMutating}
                            acceptDisabled={!insideZone}
                            onAccept={() => applyDecision(req, "accept")}
                            onReturn={() => applyDecision(req, "return")}
                            onReject={() => applyDecision(req, "reject")}
                          />
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* REJECTIONS & REVIEWS TAB */}
      {activeTab === "rejections" && (
        <div className="space-y-6">
          {/* Header & Stats Cluster */}
          <div className="glass-card dashboard-card space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-teal-700 mb-1">
                  <ShieldCheck size={15} />
                  <span className="text-[10px] font-extrabold tracking-widest uppercase">Permanent Application Archive & Rejection Intelligence</span>
                </div>
                <h2 className="text-xl font-extrabold uppercase tracking-tight text-slate-900">
                  Rejection Audit & Permanent Archive Center
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Inspect all rejected applications, review historical audit records, and process queued re-submissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void fetchApprovals();
                  void fetchHistory();
                }}
                className="flex items-center gap-2 px-4 py-2.5 bg-teal-50 hover:bg-teal-100 text-teal-800 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors border border-teal-200 self-start sm:self-auto shrink-0 shadow-xs"
              >
                <RefreshCw size={13} className={isLoading || historyLoading ? "animate-spin" : ""} />
                Refresh Records
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200 border-l-4 border-l-rose-500">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">Total Rejected Applications</div>
                <div className="text-2xl font-extrabold text-rose-600 mt-1">
                  {Math.max(allRejectedApplications.length, payload?.stats.rejected_total ?? 0)}
                </div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">Permanently archived on file</div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200 border-l-4 border-l-amber-500">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">Queued Re-Submissions</div>
                <div className="text-2xl font-extrabold text-amber-600 mt-1">{repeatRejectionApprovals.length}</div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">Pending shops with prior rejections</div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200 border-l-4 border-l-teal-600">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">Total Pending Reviews</div>
                <div className="text-2xl font-extrabold text-teal-700 mt-1">{payload?.stats.total_pending ?? 0}</div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">Awaiting admin review decision</div>
              </div>
            </div>
          </div>

          {/* Section 1: Archived Rejected Applications (Permanent System Records) */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-1">
              <div>
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-300 flex items-center gap-2">
                  <XCircle size={14} className="text-red-400" />
                  Archived Rejected Applications ({filteredRejectedApplications.length})
                </h3>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Complete permanent archive of all rejected applications with original documents and review notes.
                </p>
              </div>

              <div className="w-full sm:w-72">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={rejectionSearch}
                    onChange={(e) => setRejectionSearch(e.target.value)}
                    placeholder="Search by shop or owner..."
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-slate-600 transition-colors"
                  />
                  {rejectionSearch && (
                    <button
                      type="button"
                      onClick={() => setRejectionSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            </div>

            {filteredRejectedApplications.length === 0 ? (
              <div className="glass-card p-10 text-center space-y-3 border-slate-800">
                <ShieldCheck size={44} className="mx-auto text-teal-500/60" />
                <div className="text-sm font-bold text-slate-300">
                  {allRejectedApplications.length === 0 ? "No Rejected Applications on File" : "No Matching Applications Found"}
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {allRejectedApplications.length === 0
                    ? "No shop registrations have been rejected yet. When an application is rejected, it is preserved here indefinitely along with all submitted documents and coordinates."
                    : "No rejected applications match your search query. Try clearing the search filter."}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredRejectedApplications.map((item) => {
                  const docCount = [
                    item.shop.shop_photo_url,
                    item.shop.business_permit_url,
                    item.shop.personal_id_front_url,
                    item.shop.personal_id_back_url,
                  ].filter(Boolean).length;
                  const decidedAt = (item as HistoryItem).decided_at || item.submitted_at;
                  const reviewer = (item as HistoryItem).decided_by?.full_name || (item as HistoryItem).decided_by?.email || "System Admin";

                  return (
                    <div
                      key={item.pending_id}
                      className="glass-card p-5 border border-slate-800 hover:border-slate-700 bg-slate-900/40 rounded-2xl space-y-4 transition-all"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-3 border-b border-slate-800">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h4 className="text-xl font-black italic uppercase tracking-tight text-white">
                              {item.shop.shop_name}
                            </h4>
                            {(() => {
                              const rejCount = item.rejection_count ?? item.owner.rejection_count ?? 1;
                              const isLocked = rejCount >= 3;
                              const remaining = Math.max(0, 3 - rejCount);
                              return (
                                <>
                                  <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                                    isLocked
                                      ? "bg-red-500/25 border-red-500/50 text-red-200"
                                      : "bg-amber-500/20 border-amber-500/40 text-amber-300"
                                  }`}>
                                    {isLocked ? "Rejected · Permanent Record (3/3 Reached)" : `Rejected (Attempt ${rejCount} of 3)`}
                                  </span>
                                  {!isLocked ? (
                                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                                      Can Resubmit ({remaining} left)
                                    </span>
                                  ) : (
                                    <span className="px-2.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black uppercase tracking-wider">
                                      Resubmission Locked (0 left)
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                            <span className="px-2.5 py-0.5 rounded-md bg-slate-800 text-slate-200 text-[10px] font-bold uppercase tracking-wider border border-slate-700">
                              {item.owner.full_name}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-white/5 text-slate-400 text-[9px] font-mono border border-white/5">
                              ID: {item.pending_id.substring(0, 8)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-1.5 flex flex-wrap items-center gap-3">
                            <span>Email: <strong className="text-slate-200">{item.owner.email || "—"}</strong></span>
                            <span>·</span>
                            <span>Phone: <strong className="text-slate-200">{item.owner.contact_number || item.shop.contact_number || "—"}</strong></span>
                            <span>·</span>
                            <span>Total Rejections: <strong className="text-red-400 font-mono font-bold">{(item.rejection_count ?? item.owner.rejection_count ?? 1)} / 3</strong></span>
                            <span>·</span>
                            <span>Remaining: <strong className="text-emerald-400 font-mono font-bold">{Math.max(0, 3 - (item.rejection_count ?? item.owner.rejection_count ?? 1))} of 3</strong></span>
                            <span>·</span>
                            <span>Decision: <strong className="text-slate-300 font-mono">{formatDate(decidedAt)}</strong></span>
                            <span>·</span>
                            <span>Reviewed by: <strong className="text-slate-300">{reviewer}</strong></span>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailsTarget(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-400/40 bg-teal-500/10 text-teal-200 text-xs font-bold uppercase tracking-wider hover:bg-teal-500/20 transition-colors"
                          >
                            <Eye size={13} />
                            <span>Inspect Full Application ({docCount}/4 Docs)</span>
                          </button>
                        </div>
                      </div>

                      {/* Location & Rejection Details Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-1.5">
                          <div className="text-[9px] font-black uppercase tracking-wider text-slate-500">Shop Location</div>
                          <div className="text-xs font-bold text-slate-200 line-clamp-2">{item.shop.shop_address}</div>
                          <a
                            href={`https://www.google.com/maps?q=${item.shop.latitude},${item.shop.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-black text-teal-400 hover:text-teal-300 transition-colors uppercase tracking-wider"
                          >
                            <MapPin size={11} />
                            View Coordinates
                            <ExternalLink size={10} />
                          </a>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-1.5">
                          <div className="text-[9px] font-black uppercase tracking-wider text-slate-500">Submitted Documents</div>
                          <div className="text-xs font-bold text-slate-200">{docCount}/4 Uploaded Documents on File</div>
                          <div className="text-[10px] text-slate-400">
                            {item.shop.personal_id_type || "ID"} · Business Permit · Shop Photo
                          </div>
                        </div>

                        <div className="rounded-xl border border-red-500/20 bg-red-500/[0.05] p-3.5 space-y-1.5">
                          <div className="text-[9px] font-black uppercase tracking-wider text-red-300">Rejection Reason</div>
                          <div className="text-xs text-slate-200 leading-relaxed max-h-20 overflow-y-auto">
                            {formatRejectionReason(item.review_notes)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: Queued Re-submissions with Prior Rejections */}
          {repeatRejectionApprovals.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-slate-800">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-300 flex items-center gap-2">
                  <AlertTriangle size={14} className="text-amber-400" />
                  Pending Queued Applications With Prior Rejections ({repeatRejectionApprovals.length})
                </h3>
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Re-submitted applications currently awaiting review
                </span>
              </div>

              <div className="space-y-4">
                {repeatRejectionApprovals.map((req) => {
                  const rejCount = req.rejection_count ?? req.owner.rejection_count ?? 0;
                  const rejections = req.rejections || req.owner.rejections || [];
                  const insideZone = isOwnerShopLocationAllowed(
                    Number(req.shop.latitude),
                    Number(req.shop.longitude)
                  );

                  return (
                    <div
                      key={req.pending_id}
                      className="glass-card p-5 border border-amber-500/25 bg-amber-500/[0.03] rounded-2xl space-y-4 hover:border-amber-500/40 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-3 border-b border-amber-500/20">
                        <div>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h4 className="text-xl font-black italic uppercase tracking-tight text-white">
                              {req.shop.shop_name}
                            </h4>
                            <span className="px-3 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-wider">
                              Prior Rejections: {rejCount}
                            </span>
                            <span className="px-3 py-1 rounded-lg bg-teal-500 text-white text-[10px] font-black uppercase tracking-wider">
                              {req.owner.full_name}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                            <span>Email: <strong className="text-slate-200">{req.owner.email || "—"}</strong></span>
                            <span>·</span>
                            <span>Phone: <strong className="text-slate-200">{req.owner.contact_number || req.shop.contact_number || "—"}</strong></span>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailsTarget(req)}
                            className="px-3 py-1.5 rounded-lg border border-teal-400/35 bg-teal-500/10 text-teal-200 text-xs font-bold uppercase tracking-wider hover:bg-teal-500/20 transition-colors"
                          >
                            View Docs
                          </button>
                          <DecisionActions
                            disabled={isMutating}
                            acceptDisabled={!insideZone}
                            onAccept={() => applyDecision(req, "accept")}
                            onReturn={() => applyDecision(req, "return")}
                            onReject={() => applyDecision(req, "reject")}
                          />
                        </div>
                      </div>

                      {/* Detailed Prior Rejection Breakdown */}
                      <div className="space-y-2">
                        <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                          <AlertTriangle size={12} />
                          Prior Recorded Rejections:
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {rejections.map((rej, idx) => (
                            <div key={rej.id || idx} className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1 text-xs">
                              <div className="flex items-center justify-between text-[10px] text-slate-400">
                                <span className="font-mono text-red-400 font-bold">{formatDate(rej.rejection_date)}</span>
                                <span>Reviewed by: {rej.reviewed_by_name || "Admin"}</span>
                              </div>
                              <div className="text-slate-200 text-[11px] leading-relaxed pt-0.5">
                                <span className="text-red-400 font-bold text-[9px] uppercase tracking-wider block mb-0.5">Note:</span>
                                {rej.rejection_reason || rej.notes || "No reason specified"}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* HISTORY TAB */}
      {activeTab === "history" && (
        <div className="space-y-4">
          {historyError && (
            <div className="glass-card bg-red-500/10 border-red-500/20 p-6 flex items-center gap-4 text-red-400">
              <AlertCircle size={24} />
              <div className="text-sm font-bold uppercase tracking-widest">{historyError}</div>
            </div>
          )}

          {/* Filters */}
          <div className="glass-card dashboard-card space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <h2 className="text-[10px] font-black text-white/40 tracking-[0.4em] uppercase">
                Decision History
              </h2>
              <button
                type="button"
                onClick={() => fetchHistory()}
                className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 rounded-xl text-[10px] font-black tracking-widest uppercase transition-all"
              >
                <RefreshCw size={12} className={historyLoading ? "animate-spin" : ""} />
                Refresh
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2 relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={e => { setHistorySearch(e.target.value); setHistoryPage(0); }}
                  placeholder="Search shop or owner name..."
                  className="dashboard-input w-full rounded-xl pl-11 pr-4 py-3 text-sm font-bold"
                />
              </div>
              <DashboardSelect
                value={historyStatus}
                onChange={(v) => { setHistoryStatus(v as "all" | "approved" | "rejected"); setHistoryPage(0); }}
                options={HISTORY_STATUS_OPTIONS}
                aria-label="Filter by decision"
              />
              <div className="relative">
                <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 pointer-events-none" />
                <input
                  type="date"
                  value={historyDateFrom}
                  onChange={e => { setHistoryDateFrom(e.target.value); setHistoryPage(0); }}
                  className="dashboard-input w-full rounded-xl pl-11 pr-3 py-3 text-sm font-bold"
                  title="From submission date"
                />
              </div>
              <div className="relative">
                <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 pointer-events-none" />
                <input
                  type="date"
                  value={historyDateTo}
                  onChange={e => { setHistoryDateTo(e.target.value); setHistoryPage(0); }}
                  className="dashboard-input w-full rounded-xl pl-11 pr-3 py-3 text-sm font-bold"
                  title="To submission date"
                />
              </div>
            </div>
            {(historySearch || historyStatus !== "all" || historyDateFrom || historyDateTo) && (
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black tracking-widest uppercase text-white/40">
                  {history?.total ?? 0} matching records
                </span>
                <button
                  type="button"
                  onClick={clearHistoryFilters}
                  className="flex items-center gap-1.5 text-[10px] font-black tracking-widest uppercase text-teal-400 hover:text-teal-300"
                >
                  <XCircle size={12} /> Clear
                </button>
              </div>
            )}
          </div>

          {/* History table */}
          <div className="glass-card rounded-[28px] overflow-hidden border border-white/10">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-white/5 border-b border-white/5">
                    <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Status</th>
                    <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Shop</th>
                    <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Owner</th>
                    <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Submitted</th>
                    <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Decided</th>
                    <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Decided by</th>
                    <th className="dashboard-table-head text-[10px] font-black text-white/30 uppercase tracking-[0.2em] text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {historyLoading ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center">
                        <div className="flex flex-col items-center gap-4">
                          <Loader2 className="w-10 h-10 animate-spin text-teal-500" />
                          <span className="text-white/40 font-bold tracking-widest text-xs uppercase">
                            Loading decision history...
                          </span>
                        </div>
                      </td>
                    </tr>
                  ) : !history || history.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center">
                        <div className="flex flex-col items-center gap-4 opacity-30">
                          <HistoryIcon className="w-12 h-12" />
                          <span className="text-sm font-bold tracking-widest uppercase">No decisions match these filters</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    history.items.map(item => (
                      <HistoryRow
                        key={item.pending_id}
                        item={item}
                        expanded={expandedRow === item.pending_id}
                        onToggle={() => setExpandedRow(expandedRow === item.pending_id ? null : item.pending_id)}
                        onSelectImage={setSelectedImage}
                      />
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {history && history.items.length > 0 && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 px-4 py-3 border-t border-white/5 bg-black/20">
                <div className="text-[10px] font-black tracking-widest uppercase text-white/40">
                  {historyPage * historyPageSize + 1}–{Math.min((historyPage + 1) * historyPageSize, history.total)} of {history.total}
                  <span className="ml-3 text-teal-400/70">{history.stats.page_approved} approved</span>
                  <span className="ml-2 text-red-400/70">{history.stats.page_rejected} rejected</span>
                </div>
                <div className="flex items-center gap-2">
                  <DashboardSelect
                    value={String(historyPageSize)}
                    onChange={(v) => { setHistoryPageSize(Number(v)); setHistoryPage(0); }}
                    options={HISTORY_PAGE_SIZE_OPTIONS}
                    size="sm"
                    aria-label="Rows per page"
                  />
                  <button
                    type="button"
                    disabled={historyPage === 0}
                    onClick={() => setHistoryPage(p => Math.max(0, p - 1))}
                    className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-[11px] font-black tracking-widest uppercase disabled:opacity-30 disabled:pointer-events-none"
                  >
                    Prev
                  </button>
                  <span className="text-[11px] font-bold text-white/60 px-2">
                    {historyPage + 1} / {totalHistoryPages}
                  </span>
                  <button
                    type="button"
                    disabled={historyPage >= totalHistoryPages - 1}
                    onClick={() => setHistoryPage(p => Math.min(totalHistoryPages - 1, p + 1))}
                    className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-[11px] font-black tracking-widest uppercase disabled:opacity-30 disabled:pointer-events-none"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Review Details Modal — centered, viewport-safe */}
      {detailsTarget && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
          onClick={() => setDetailsTarget(null)}
        >
          <div
            className="flex w-full max-w-3xl max-h-[min(84dvh,760px)] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b1220] shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-teal-400/10"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-details-title"
          >
            <div className="shrink-0 border-b border-white/10 px-4 py-3 flex items-start justify-between gap-3 bg-[#0d1524]">
              <div className="min-w-0">
                <p className="text-[8px] font-black uppercase tracking-[0.28em] text-teal-400/80 mb-0.5">
                  Application review
                </p>
                <h3
                  id="review-details-title"
                  className="text-lg sm:text-xl font-black italic tracking-tighter uppercase text-white truncate"
                >
                  {detailsTarget.shop.shop_name}
                </h3>
                <p className="text-[10px] text-white/45 mt-0.5 truncate">
                  {detailsTarget.owner.full_name}
                  {detailsTarget.owner.email ? ` · ${detailsTarget.owner.email}` : ""}
                </p>
                <p className="text-[9px] text-white/30 mt-1">
                  Submitted {formatDate(detailsTarget.submitted_at)}
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-lg p-1.5 text-white/40 hover:text-white hover:bg-white/5 transition-colors"
                onClick={() => setDetailsTarget(null)}
                aria-label="Close details"
              >
                <XCircle size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3">
              <div className="grid sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                  <div className="text-[9px] font-black text-teal-400/70 uppercase tracking-widest mb-2.5 pb-2 border-b border-white/5">
                    Owner
                  </div>
                  <div className="space-y-2.5">
                    <DetailField label="Owner ID" value={detailsTarget.owner.owner_id || "—"} />
                    <DetailField label="Name" value={detailsTarget.owner.full_name} />
                    <DetailField label="Email" value={detailsTarget.owner.email || "—"} />
                    <DetailField label="Contact" value={detailsTarget.owner.contact_number || "—"} />
                    <DetailField
                      label="Total Rejections"
                      value={String(detailsTarget.rejection_count ?? detailsTarget.owner.rejection_count ?? 0)}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                  <div className="text-[9px] font-black text-teal-400/70 uppercase tracking-widest mb-2.5 pb-2 border-b border-white/5">
                    Shop
                  </div>
                  <div className="space-y-2.5">
                    <DetailField label="Application ID" value={detailsTarget.pending_id} />
                    <DetailField label="Shop name" value={detailsTarget.shop.shop_name} />
                    <DetailField label="Address" value={detailsTarget.shop.shop_address} />
                    <DetailField label="Shop contact" value={detailsTarget.shop.contact_number || "—"} />
                    <DetailField label="ID type" value={detailsTarget.shop.personal_id_type || "—"} />
                    <DetailField
                      label="Map pin"
                      value={`${Number(detailsTarget.shop.latitude).toFixed(5)}, ${Number(detailsTarget.shop.longitude).toFixed(5)}`}
                      href={`https://www.google.com/maps?q=${detailsTarget.shop.latitude},${detailsTarget.shop.longitude}`}
                    />
                    <DetailField
                      label="Service area"
                      value={(() => {
                        const lat = Number(detailsTarget.shop.latitude);
                        const lng = Number(detailsTarget.shop.longitude);
                        if (!isOwnerShopLocationAllowed(lat, lng)) return "Outside service area";
                        const zone = getOwnerShopZoneName(lat, lng);
                        return zone ? `Inside: ${zone}` : "Inside service area";
                      })()}
                    />
                  </div>
                  <div className="mt-3 pt-3 border-t border-white/5">
                    <PinnedLocationMap
                      latitude={detailsTarget.shop.latitude}
                      longitude={detailsTarget.shop.longitude}
                      shopName={detailsTarget.shop.shop_name}
                      height="150px"
                    />
                  </div>
                </div>
              </div>

              {(() => {
                const rejections = detailsTarget.rejections || detailsTarget.owner.rejections || [];
                const rejCount = detailsTarget.rejection_count ?? detailsTarget.owner.rejection_count ?? rejections.length;
                if (rejCount === 0 && rejections.length === 0) return null;

                return (
                  <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-red-500/20 pb-2">
                      <div className="flex items-center gap-2 text-[9px] font-black text-red-400 uppercase tracking-widest">
                        <AlertTriangle size={12} />
                        Rejection History (Total Rejections: {rejCount})
                      </div>
                      <span className="text-[8px] font-bold text-red-300 tracking-wider">
                        {rejCount} record{rejCount === 1 ? "" : "s"}
                      </span>
                    </div>
                    {rejections.length > 0 ? (
                      <div className="space-y-2 pt-1 max-h-48 overflow-y-auto">
                        {rejections.map((rej, idx) => (
                          <div key={rej.id || idx} className="rounded-lg bg-black/40 border border-red-500/15 p-2.5 text-[11px] space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[9px] text-white/50">
                              <span className="font-mono text-red-300 font-bold">{formatDate(rej.rejection_date)}</span>
                              <span>Reviewer: {rej.reviewed_by_name || "Admin"}</span>
                            </div>
                            {rej.shop_name && (
                              <div className="font-bold text-white/90 text-[10px]">
                                Shop: <span className="text-white">{rej.shop_name}</span>
                              </div>
                            )}
                            <div className="text-white/80 text-[11px] leading-relaxed bg-white/5 p-2 rounded">
                              <span className="text-red-400 font-bold uppercase text-[9px] tracking-wider block mb-0.5">Reason:</span>
                              {rej.rejection_reason || rej.notes || "No reason specified"}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-white/70 italic p-1">
                        Owner has {rejCount} recorded rejection{rejCount === 1 ? "" : "s"} in the system.
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-[9px] font-black text-white/30 uppercase tracking-widest">
                    Verification documents
                  </div>
                  <span className="text-[8px] font-bold text-teal-400/80 tracking-wider">
                    {[
                      detailsTarget.shop.shop_photo_url,
                      detailsTarget.shop.business_permit_url,
                      detailsTarget.shop.personal_id_front_url,
                      detailsTarget.shop.personal_id_back_url,
                    ].filter(Boolean).length}
                    /4 attached
                  </span>
                </div>
                <DocsGrid req={detailsTarget} setSelectedImage={setSelectedImage} compact />
              </div>
            </div>

            <div className="shrink-0 border-t border-white/10 px-3 sm:px-4 py-2.5 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 bg-[#0d1524]">
              <button
                type="button"
                onClick={() => setDetailsTarget(null)}
                className="h-7 px-2.5 rounded-md bg-white/5 text-white/70 text-[8px] font-black tracking-widest uppercase hover:bg-white/10 transition-colors"
              >
                Close
              </button>
              {detailsTarget.status !== "rejected" && detailsTarget.status !== "approved" && (
                <DecisionActions
                  className="w-auto self-end"
                  disabled={isMutating}
                  acceptDisabled={
                    !isOwnerShopLocationAllowed(
                      Number(detailsTarget.shop.latitude),
                      Number(detailsTarget.shop.longitude),
                    )
                  }
                  onAccept={() => applyDecision(detailsTarget, "accept")}
                  onReturn={() => applyDecision(detailsTarget, "return")}
                  onReject={() => applyDecision(detailsTarget, "reject")}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {selectedImage && (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center p-4 sm:p-5 bg-black/92 backdrop-blur-md animate-in fade-in duration-300"
          onClick={() => setSelectedImage(null)}
        >
          <div className="absolute top-4 right-4 text-white/40 hover:text-white cursor-pointer transition-colors z-10">
            <XCircle size={36} />
          </div>
          <div className="relative w-full max-w-5xl max-h-[85dvh] rounded-2xl overflow-hidden border border-white/10 shadow-2xl animate-in zoom-in-95 duration-300">
            <img
              src={selectedImage}
              alt="Verification Document"
              className="w-full max-h-[85dvh] object-contain bg-black/40"
            />
          </div>
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-[10px] font-black text-white/25 uppercase tracking-[0.4em]">
            Click anywhere to exit
          </div>
        </div>
      )}

      {approveTarget && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-5 bg-black/80 backdrop-blur-sm"
          onClick={closeApproveModal}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0b1220] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-teal-400 mb-4">
              <AlertTriangle size={20} />
              <h3 className="text-lg font-black text-white uppercase tracking-tight">
                Approve Application
              </h3>
            </div>
            <p className="text-sm text-white/70 mb-2">
              Approve <strong>{approveTarget.shop.shop_name}</strong> for{" "}
              <strong>{approveTarget.owner.full_name}</strong>?
            </p>
            <p className="text-xs text-white/45 mb-5">
              This will authorize the shop on the map and give the owner full dashboard access.
              This action cannot be undone from this screen.
            </p>
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-200 font-semibold">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={closeApproveModal}
                className="px-4 py-2 rounded-lg bg-white/5 text-white/70 text-xs font-black tracking-widest uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={submitApprove}
                className="px-4 py-2 rounded-lg bg-teal-500 hover:bg-teal-400 text-white text-xs font-black tracking-widest uppercase flex items-center gap-2"
              >
                {isMutating ? <Loader2 size={14} className="animate-spin" /> : null}
                {isMutating ? "Approving..." : "Approve Shop"}
              </button>
            </div>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-5 bg-black/80 backdrop-blur-sm"
          onClick={closeRejectModal}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-[#0f172a] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-5 pb-4 border-b border-slate-800">
              <div>
                <h3 className="text-xl font-bold text-white tracking-tight">
                  {reviewKind === "return" ? "Return Application" : "Reject Application"}
                </h3>
                <p className="text-sm font-semibold text-slate-300 mt-1">
                  {rejectTarget.shop.shop_name} <span className="text-slate-500 font-normal">({rejectTarget.owner.full_name})</span>
                </p>
                <p className="text-xs text-slate-400 mt-2">
                  {reviewKind === "return"
                    ? "The shop owner will be notified to correct the flagged items and resubmit. This is not a final rejection."
                    : (() => {
                        const currentRej = rejectTarget.rejection_count ?? rejectTarget.owner.rejection_count ?? 0;
                        const nextRej = currentRej + 1;
                        if (nextRej >= 3) {
                          return `This will record rejection #3 of 3 (FINAL LOCKOUT). The shop owner cannot edit or resubmit anymore.`;
                        }
                        return `This will record rejection #${nextRej} of 3. The owner will have ${3 - nextRej} resubmission attempt(s) remaining before permanent lockout.`;
                      })()}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Rejections Recorded:</span>
                  <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${
                    (rejectTarget.rejection_count ?? rejectTarget.owner.rejection_count ?? 0) > 0
                      ? "bg-red-500/20 text-red-300 border border-red-500/30"
                      : "bg-slate-800 text-slate-300"
                  }`}>
                    {rejectTarget.rejection_count ?? rejectTarget.owner.rejection_count ?? 0} of 3
                  </span>
                  {(rejectTarget.rejection_count ?? rejectTarget.owner.rejection_count ?? 0) > 0 && (
                    <span className="text-[11px] text-amber-400 font-medium">
                      ({3 - (rejectTarget.rejection_count ?? rejectTarget.owner.rejection_count ?? 0)} attempt(s) remaining before lockout)
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isMutating}
                className="text-slate-400 hover:text-white transition-colors p-1"
                onClick={closeRejectModal}
                aria-label="Close modal"
              >
                <XCircle size={22} />
              </button>
            </div>

            <div className="mb-5">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2.5">
                Flag Specific Issues (Optional)
              </label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {REJECTION_FIELD_OPTIONS.map((opt) => (
                  <label
                    key={opt.code}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-900/60 hover:bg-slate-800/80 px-3 py-2.5 text-xs font-medium text-slate-200 cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={rejectFields.includes(opt.code)}
                      onChange={() => toggleRejectField(opt.code)}
                      className="rounded border-slate-700 bg-slate-950 text-red-500 focus:ring-0"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                {reviewKind === "return" ? "Reason for Return & Instructions" : "Rejection Reason"}
              </label>
              <textarea
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder={
                  reviewKind === "return"
                    ? "Enter the reasons and instructions for the shop owner detailing what needs to be updated before resubmission..."
                    : "Enter the detailed reason for rejecting this application..."
                }
                rows={6}
                className="dashboard-input w-full rounded-xl p-3.5 text-sm font-normal text-slate-100 placeholder:text-slate-500 min-h-[150px] resize-y leading-relaxed"
              />
            </div>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-200 font-semibold">
                {error}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-3 pt-4 border-t border-slate-800">
              <button
                type="button"
                disabled={isMutating}
                onClick={closeRejectModal}
                className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-bold tracking-wider uppercase transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={submitReviewDecision}
                className={`px-5 py-2.5 rounded-lg text-white text-xs font-bold tracking-wider uppercase transition-colors ${
                  reviewKind === "return"
                    ? "bg-amber-600 hover:bg-amber-500 text-white font-black"
                    : "bg-red-600 hover:bg-red-500 text-white font-black"
                }`}
              >
                {isMutating
                  ? "Submitting..."
                  : reviewKind === "return"
                    ? "Return to Owner"
                    : "Reject Application"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────── Subcomponents ───────────────────────────── */

function DecisionActions({
  disabled,
  acceptDisabled,
  onAccept,
  onReturn,
  onReject,
  className = "",
}: {
  disabled?: boolean;
  acceptDisabled?: boolean;
  onAccept: () => void;
  onReturn: () => void;
  onReject: () => void;
  className?: string;
}) {
  return (
    <div
      className={`inline-flex items-center gap-2 ${className}`}
      role="group"
      aria-label="Application decision"
    >
      <button
        type="button"
        disabled={disabled || acceptDisabled}
        onClick={onAccept}
        title={acceptDisabled ? "Blocked — outside service area" : "Accept application"}
        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:hover:bg-emerald-600 disabled:cursor-not-allowed transition-colors"
      >
        <CheckCircle2 size={14} />
        Accept
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onReturn}
        title="Return for owner fixes"
        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-40 transition-colors"
      >
        <Undo2 size={14} />
        Return
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onReject}
        title="Reject application"
        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white bg-red-600 hover:bg-red-500 disabled:opacity-40 transition-colors"
      >
        <XCircle size={14} />
        Reject
      </button>
    </div>
  );
}

function HistoryRow({
  item,
  expanded,
  onToggle,
  onSelectImage,
}: {
  item: HistoryItem;
  expanded: boolean;
  onToggle: () => void;
  onSelectImage: (url: string) => void;
}) {
  const isApproved = item.status === "approved";
  return (
    <>
      <tr
        className={`hover:bg-white/5 transition-colors cursor-pointer ${expanded ? "bg-white/5" : ""}`}
        onClick={onToggle}
      >
        <td className="px-6 py-5 align-top">
          <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest ${
            isApproved
              ? "text-teal-400 bg-teal-500/10 border-teal-500/30"
              : "text-red-400 bg-red-500/10 border-red-500/30"
          }`}>
            {isApproved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
            {item.status}
          </div>
        </td>
        <td className="px-6 py-5 align-top">
          <div className="text-sm font-bold tracking-tight text-white/90">{item.shop.shop_name}</div>
          <div className="text-[10px] text-white/40 truncate max-w-[260px]">{item.shop.shop_address}</div>
        </td>
        <td className="px-6 py-5 align-top">
          <div className="text-[12px] font-bold text-white/80">{item.owner.full_name}</div>
          <div className="text-[10px] text-white/40">{item.owner.email || "—"}</div>
        </td>
        <td className="px-6 py-5 align-top text-[11px] text-white/70 font-mono">
          {formatDate(item.submitted_at)}
        </td>
        <td className="px-6 py-5 align-top text-[11px] text-white/70 font-mono">
          {formatDate(item.decided_at)}
        </td>
        <td className="px-6 py-5 align-top">
          {item.decided_by ? (
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/5 border border-white/5 flex items-center justify-center">
                <UserIcon className="w-3.5 h-3.5 text-white/40" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-white/80 truncate max-w-[140px]">
                  {item.decided_by.full_name || "Admin"}
                </div>
                <div className="text-[9px] text-red-400 font-black uppercase tracking-widest">admin</div>
              </div>
            </div>
          ) : (
            <span className="text-[10px] text-white/20">—</span>
          )}
        </td>
        <td className="px-6 py-5 align-top text-right">
          <button className="p-2 hover:bg-white/10 rounded-lg transition-colors">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={7} className="px-6 py-0 bg-black/30">
            <div className="py-4 grid lg:grid-cols-2 gap-3">
              <div className="bg-white/5 rounded-2xl p-5 border border-white/5 space-y-3 text-[11px]">
                <div className="text-[10px] text-white/30 font-black uppercase tracking-widest mb-2">
                  Decision context
                </div>
                <Kv label="Pending ID" value={item.pending_id} mono />
                <Kv label="Total Rejections" value={String(item.rejection_count ?? item.owner.rejection_count ?? 0)} />
                <Kv label="Owner contact" value={item.owner.contact_number || "—"} />
                <Kv label="Owner email" value={item.owner.email || "—"} />
                <Kv label="Coordinates"
                    value={`${item.shop.latitude}, ${item.shop.longitude}`}
                    href={`https://www.google.com/maps?q=${item.shop.latitude},${item.shop.longitude}`} />
                <div className="pt-2">
                  <PinnedLocationMap
                    latitude={item.shop.latitude}
                    longitude={item.shop.longitude}
                    shopName={item.shop.shop_name}
                    height="140px"
                  />
                </div>
                <Kv label="Notes" value={item.review_notes || "—"} multiline />
              </div>
              <div className="bg-white/5 rounded-2xl p-5 border border-white/5">
                <div className="text-[10px] text-white/30 font-black uppercase tracking-widest mb-3">
                  Submitted documents
                </div>
                <DocsGrid req={item} setSelectedImage={onSelectImage} compact />
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function DetailField({
  label,
  value,
  href,
}: {
  label: string;
  value: string;
  href?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[8px] font-black uppercase tracking-[0.18em] text-white/30 mb-0.5">
        {label}
      </div>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="block text-[12px] font-semibold text-teal-300 hover:text-teal-200 break-words leading-snug"
        >
          {value}
        </a>
      ) : (
        <div className="text-[12px] font-semibold text-white/85 break-words leading-snug">
          {value}
        </div>
      )}
    </div>
  );
}

function Kv({
  label, value, mono, multiline, href,
}: { label: string; value: string; mono?: boolean; multiline?: boolean; href?: string }) {
  const inner = (
    <span className={`text-white/80 ${mono ? "font-mono text-[10px]" : "font-bold"} ${multiline ? "" : "truncate"}`}>
      {value}
    </span>
  );
  return (
    <div className={`flex ${multiline ? "flex-col" : "items-start justify-between gap-3"}`}>
      <span className="text-[9px] text-white/30 font-black uppercase tracking-widest pt-0.5 shrink-0">
        {label}
      </span>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="text-teal-400 hover:text-teal-300 break-all text-right">
          {value}
        </a>
      ) : (
        <div className={`${multiline ? "mt-1 text-[11px] text-white/70 italic" : "text-right"} break-all`}>{inner}</div>
      )}
    </div>
  );
}

function DocsGrid({
  req,
  setSelectedImage,
  compact,
}: {
  req: ApprovalItem;
  setSelectedImage: (url: string) => void;
  compact?: boolean;
}) {
  const tiles: { key: string; label: string; icon: LucideIcon; url: string | null }[] = [
    { key: "photo", label: "Shop Photo", icon: ImageIcon, url: req.shop.shop_photo_url },
    { key: "permit", label: "Permit", icon: FileText, url: req.shop.business_permit_url },
    { key: "id_front", label: `${req.shop.personal_id_type || "ID"} (F)`, icon: ImageIcon, url: req.shop.personal_id_front_url },
    { key: "id_back", label: `${req.shop.personal_id_type || "ID"} (B)`, icon: ImageIcon, url: req.shop.personal_id_back_url },
  ];
  return (
    <div className={`grid ${compact ? "grid-cols-2 sm:grid-cols-4 gap-2" : "grid-cols-2 gap-4"}`}>
      {tiles.map(t => (
        <div key={t.key} className={`bg-white/5 rounded-lg border border-white/5 group/doc ${compact ? "p-1.5" : "p-3"}`}>
          <div className={`flex items-center gap-1 text-white/40 ${compact ? "mb-1.5" : "mb-3"}`}>
            <t.icon size={compact ? 10 : 12} />
            <span className="text-[8px] font-black uppercase tracking-widest truncate">{t.label}</span>
          </div>
          {t.url ? (
            <div
              onClick={() => setSelectedImage(t.url!)}
              className={`relative w-full rounded-md overflow-hidden bg-black/30 border border-white/5 cursor-zoom-in group-hover/doc:border-teal-500/30 transition-all ${compact ? "aspect-[5/4] max-h-24" : "aspect-square"}`}
            >
              <img src={t.url} alt={t.label} className="w-full h-full object-cover opacity-85 group-hover/doc:opacity-100 transition-opacity" />
              <div className="absolute inset-0 bg-teal-500/5 opacity-0 group-hover/doc:opacity-100 transition-opacity" />
            </div>
          ) : (
            <div className={`w-full rounded-md bg-black/20 border border-white/5 flex items-center justify-center ${compact ? "aspect-[5/4] max-h-24" : "aspect-square"}`}>
              <span className={`text-[9px] italic ${t.key === "photo" ? "text-white/20" : "text-red-400 font-bold"}`}>
                {t.key === "photo" ? "No photo" : "Missing"}
              </span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
