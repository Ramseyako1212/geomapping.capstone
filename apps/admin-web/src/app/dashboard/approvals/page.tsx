"use client";

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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

type ApprovalItem = {
  pending_id: string;
  status: string;
  review_notes: string | null;
  submitted_at: string;
  owner: {
    owner_id: string | null;
    user_id: string | null;
    full_name: string;
    contact_number: string | null;
    email: string | null;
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

export default function ApprovalsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <Loader2 className="w-12 h-12 animate-spin text-teal-500/50" />
        </div>
      }
    >
      <ApprovalsPageInner />
    </Suspense>
  );
}

function ApprovalsPageInner() {
  const { token } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: "pending" | "history" = tabParam === "history" ? "history" : "pending";

  const setActiveTab = useCallback(
    (next: "pending" | "history") => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", next);
      router.replace(`/dashboard/approvals?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const pendingQueueRef = useRef<HTMLDivElement | null>(null);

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
  const [rejectFixes, setRejectFixes] = useState("");
  const [highlightPending, setHighlightPending] = useState(false);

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

  const focusPendingQueue = useCallback(() => {
    setActiveTab("pending");
    setHighlightPending(true);
    window.setTimeout(() => {
      pendingQueueRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    window.setTimeout(() => setHighlightPending(false), 1600);
  }, [setActiveTab]);

  useEffect(() => {
    if (searchParams.get("focus") !== "queue") return;
    setHighlightPending(true);
    const scrollTimer = window.setTimeout(() => {
      pendingQueueRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    const clearHighlight = window.setTimeout(() => setHighlightPending(false), 1600);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("focus");
    if (!params.get("tab")) params.set("tab", "pending");
    router.replace(`/dashboard/approvals?${params.toString()}`, { scroll: false });
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearHighlight);
    };
  }, [searchParams, router]);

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
  useEffect(() => { if (activeTab === "history") fetchHistory(); }, [activeTab, fetchHistory]);

  const pendingApprovals = useMemo(
    () =>
      (payload?.approvals || []).filter(
        (item) => item.status === "pending" || item.status === "under_review"
      ),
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
    setRejectFixes("");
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
    setRejectFixes("");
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
    if (rejectFields.length === 0 && !rejectNote.trim() && !rejectFixes.trim()) {
      setError(reviewKind === "return"
        ? "Select at least one return reason or provide a note."
        : "Select at least one rejection reason or provide a note.");
      return;
    }
    try {
      setIsMutating(true);
      setError(null);
      const fieldFixes = rejectFields
        .map((code) => REJECTION_FIELD_OPTIONS.find((opt) => opt.code === code)?.fix)
        .filter((line) => Boolean(line));
      const extraFixes = rejectFixes
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const requiredFixes = [...fieldFixes, ...extraFixes];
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
      setRejectTarget(null);
      setRejectFields([]);
      setRejectNote("");
      setRejectFixes("");
      await fetchApprovals();
      if (activeTab === "history") void fetchHistory();
    } catch (err: unknown) {
      setError(getErrorMessage(err, reviewKind === "return" ? "Return request failed" : "Reject request failed"));
    } finally {
      setIsMutating(false);
    }
  };

  const statsMatrix = [
    {
      label: "PENDING SHOPS",
      value: payload?.stats.total_pending ?? 0,
      icon: Activity,
      color: "text-teal-400",
      badge: "LIVE",
      action: "pending" as const,
      hint: "Open pending queue",
    },
    {
      label: "APPROVED TODAY",
      value: payload?.stats.approved_today ?? 0,
      icon: ShieldCheck,
      color: "text-white",
      badge: "TODAY",
      action: "history" as const,
      hint: "Open decision history",
    },
    {
      label: "REJECTED TOTAL",
      value: payload?.stats.rejected_total ?? 0,
      icon: XCircle,
      color: "text-red-400",
      badge: "ALL TIME",
      action: "history" as const,
      hint: "Open decision history",
    },
    {
      label: "LIVE ON MAP",
      value: payload?.stats.live_shops ?? 0,
      icon: Car,
      color: "text-green-400",
      badge: "ACTIVE",
      action: null,
      hint: null,
    },
  ];

  const totalHistoryPages = history ? Math.max(1, Math.ceil(history.total / historyPageSize)) : 1;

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

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-white/5">
        <button
          type="button"
          onClick={() => setActiveTab("pending")}
          className={`px-6 py-3 -mb-px border-b-2 text-[11px] font-black tracking-[0.25em] uppercase transition-all ${
            activeTab === "pending"
              ? "border-teal-400 text-teal-300"
              : "border-transparent text-white/40 hover:text-white/70"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Activity size={14} /> Pending Queue
            {pendingApprovals.length > 0 && (
              <span className="ml-1 px-2 py-0.5 rounded-full bg-teal-500 text-teal-950 text-[10px]">
                {pendingApprovals.length}
              </span>
            )}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`px-6 py-3 -mb-px border-b-2 text-[11px] font-black tracking-[0.25em] uppercase transition-all ${
            activeTab === "history"
              ? "border-teal-400 text-teal-300"
              : "border-transparent text-white/40 hover:text-white/70"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <HistoryIcon size={14} /> Decision History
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
            {statsMatrix.map((stat, i) => {
              const cardClass =
                "glass-card dashboard-card group hover:bg-white/5 transition-all text-left w-full" +
                (stat.action === "pending" ? " ring-1 ring-teal-500/30 hover:ring-teal-400/60" : "");
              const body = (
                <>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center">
                      <stat.icon className={`w-6 h-6 ${stat.color}`} />
                    </div>
                    <span className="text-[9px] font-black text-white/20 tracking-widest uppercase">{stat.badge}</span>
                  </div>
                  <div className="dashboard-stat-value mb-1 leading-none">{stat.value}</div>
                  <div className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">{stat.label}</div>
                  {stat.hint && (
                    <div className="mt-3 flex items-center gap-1 text-[9px] font-black tracking-widest uppercase text-teal-400/70 group-hover:text-teal-300 transition-colors">
                      {stat.hint}
                      <ChevronRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  )}
                </>
              );
              if (stat.action === "pending") {
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={focusPendingQueue}
                    className={cardClass}
                    title="Review pending shops"
                  >
                    {body}
                  </button>
                );
              }
              if (stat.action === "history") {
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setActiveTab("history")}
                    className={cardClass}
                    title={stat.hint ?? undefined}
                  >
                    {body}
                  </button>
                );
              }
              return (
                <div key={i} className={cardClass}>
                  {body}
                </div>
              );
            })}
          </div>

          {/* Main Approval Queue */}
          <div
            ref={pendingQueueRef}
            id="pending-queue"
            className={`space-y-4 scroll-mt-6 transition-shadow duration-500 rounded-2xl ${
              highlightPending ? "ring-2 ring-teal-400/50 shadow-lg shadow-teal-500/20" : ""
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pl-2">
              <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase">
                Shops waiting for approval
              </h2>
              <button
                type="button"
                onClick={focusPendingQueue}
                className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2 rounded-xl bg-teal-500/15 border border-teal-400/30 text-teal-300 text-[10px] font-black tracking-widest uppercase hover:bg-teal-500/25 transition-all"
              >
                <Activity size={12} />
                Review pending ({pendingApprovals.length})
              </button>
            </div>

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
                              <span
                                className={`px-3 py-1 rounded-lg text-[9px] font-black tracking-widest uppercase ${
                                  req.status === "under_review"
                                    ? "bg-amber-500/20 border border-amber-400/40 text-amber-300"
                                    : "bg-teal-500/20 border border-teal-400/40 text-teal-300"
                                }`}
                              >
                                {req.status === "under_review" ? "Returned / under review" : "Pending"}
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
                    <DetailField label="Name" value={detailsTarget.owner.full_name} />
                    <DetailField label="Email" value={detailsTarget.owner.email || "—"} />
                    <DetailField label="Contact" value={detailsTarget.owner.contact_number || "—"} />
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                  <div className="text-[9px] font-black text-teal-400/70 uppercase tracking-widest mb-2.5 pb-2 border-b border-white/5">
                    Shop
                  </div>
                  <div className="space-y-2.5">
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
                </div>
              </div>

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
            className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#0b1220] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-lg font-black text-white">
                  {reviewKind === "return" ? "Return Application" : "Reject Application"}
                </h3>
                <p className="text-xs text-white/50 mt-1">
                  {rejectTarget.shop.shop_name} — {rejectTarget.owner.full_name}
                </p>
                <p className="text-xs text-white/40 mt-2">
                  {reviewKind === "return"
                    ? "The owner can fix the flagged items and resubmit. This is not a final rejection."
                    : "This is final. The owner cannot edit or resubmit this application."}
                </p>
              </div>
              <button
                type="button"
                disabled={isMutating}
                className="text-white/40 hover:text-white"
                onClick={closeRejectModal}
              >
                <XCircle size={24} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-4">
              {REJECTION_FIELD_OPTIONS.map((opt) => (
                <label
                  key={opt.code}
                  className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-white/80 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={rejectFields.includes(opt.code)}
                    onChange={() => toggleRejectField(opt.code)}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <textarea
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Optional admin note shown to the owner..."
              className="dashboard-input w-full rounded-xl p-3 text-sm font-medium min-h-[90px]"
            />

            <textarea
              value={rejectFixes}
              onChange={(e) => setRejectFixes(e.target.value)}
              placeholder="Optional extra required fixes (one per line). Selected reasons already include a fix instruction."
              className="dashboard-input w-full rounded-xl p-3 text-sm font-medium min-h-[80px] mt-3"
            />

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={closeRejectModal}
                className="px-4 py-2 rounded-lg bg-white/5 text-white/70 text-xs font-black tracking-widest uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={submitReviewDecision}
                className={`px-4 py-2 rounded-lg text-white text-xs font-black tracking-widest uppercase ${
                  reviewKind === "return"
                    ? "bg-amber-500 hover:bg-amber-400 text-amber-950"
                    : "bg-red-500/80 hover:bg-red-500"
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
      className={`inline-flex w-auto rounded-md overflow-hidden border border-white/10 bg-black/25 p-0.5 gap-0.5 ${className}`}
      role="group"
      aria-label="Application decision"
    >
      <button
        type="button"
        disabled={disabled || acceptDisabled}
        onClick={onAccept}
        title={acceptDisabled ? "Blocked — outside service area" : "Accept application"}
        className="inline-flex h-6 min-w-[72px] items-center justify-center gap-1 rounded px-2 text-[8px] font-black uppercase tracking-[0.08em] text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-35 disabled:hover:bg-emerald-400 disabled:cursor-not-allowed transition-colors"
      >
        <CheckCircle2 size={10} />
        Accept
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onReturn}
        title="Return for owner fixes"
        className="inline-flex h-6 min-w-[72px] items-center justify-center gap-1 rounded px-2 text-[8px] font-black uppercase tracking-[0.08em] text-amber-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 transition-colors"
      >
        <Undo2 size={10} />
        Return
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onReject}
        title="Reject application"
        className="inline-flex h-6 min-w-[72px] items-center justify-center gap-1 rounded px-2 text-[8px] font-black uppercase tracking-[0.08em] text-white bg-red-500 hover:bg-red-400 disabled:opacity-40 transition-colors"
      >
        <XCircle size={10} />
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
                <Kv label="Owner contact" value={item.owner.contact_number || "—"} />
                <Kv label="Owner email" value={item.owner.email || "—"} />
                <Kv label="Coordinates"
                    value={`${item.shop.latitude}, ${item.shop.longitude}`}
                    href={`https://www.google.com/maps?q=${item.shop.latitude},${item.shop.longitude}`} />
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
