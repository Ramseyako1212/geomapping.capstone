"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CalendarOff, Loader2, LogIn, ShieldCheck, UserPlus, UserX } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import {
  ADMIN_BACKGROUND_POLL_MS,
  useVisibilityAwarePoll,
} from "@/lib/useVisibilityAwarePoll";

type ApprovalRequest = {
  pending_id: string;
  status: string;
  submitted_at: string;
  owner: {
    full_name: string;
    email: string | null;
  };
  shop: {
    shop_name: string;
    shop_address: string;
  };
};

type AuthEvent = {
  log_id: string;
  action_type: "ACCOUNT_REGISTERED" | "LOGIN_SUCCESS" | "BOOKING_CANCELLED" | "BOOKING_NO_SHOW" | string;
  role: string;
  email: string | null;
  name: string | null;
  method: string | null;
  shop_name?: string | null;
  created_at: string;
};

function isBookingEvent(actionType: string) {
  return actionType === "BOOKING_CANCELLED" || actionType === "BOOKING_NO_SHOW";
}

const AUTH_SEEN_KEY = "wq-admin-bell-auth-seen";

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = Date.now();
  const diffMs = now - d.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  const hrs = Math.floor(mins / 60);
  if (mins < 60) return `${mins}m ago`;
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getSeenAt(): string | null {
  try {
    return localStorage.getItem(AUTH_SEEN_KEY);
  } catch {
    return null;
  }
}

function markAuthSeen() {
  try {
    localStorage.setItem(AUTH_SEEN_KEY, new Date().toISOString());
  } catch {
    /* ignore */
  }
}

export default function AdminNotificationBell() {
  const { token } = useAuth();
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [authEvents, setAuthEvents] = useState<AuthEvent[]>([]);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setSeenAt(getSeenAt());
  }, []);

  const unseenAuth = authEvents.filter((e) => !seenAt || e.created_at > seenAt);
  const bookingEvents = authEvents.filter((e) => isBookingEvent(e.action_type));
  const signInEvents = authEvents.filter((e) => !isBookingEvent(e.action_type));
  const badgeCount = requests.length + unseenAuth.length;

  const fetchBell = useCallback(async () => {
    if (!token) return;
    const auth = { Authorization: `Bearer ${token}` };
    try {
      const [reqRes, authRes] = await Promise.all([
        apiFetch("/admin/approvals?status=open", { headers: auth }),
        apiFetch("/admin/auth-activity?limit=30", { headers: auth }),
      ]);
      const reqData = await reqRes.json().catch(() => null);
      const authData = await authRes.json().catch(() => null);

      if (!reqRes.ok && !authRes.ok) {
        setError(reqData?.error || authData?.error || "Failed to load notifications");
        return;
      }
      setError("");
      if (reqRes.ok && Array.isArray(reqData?.approvals)) {
        setRequests(reqData.approvals);
      }
      if (authRes.ok && Array.isArray(authData?.events)) {
        setAuthEvents(authData.events);
      }
    } catch {
      setError("Could not reach notification service");
    }
  }, [token]);

  const loadWithSpinner = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    await fetchBell();
    setLoading(false);
  }, [fetchBell, token]);

  useEffect(() => {
    if (token) void fetchBell();
  }, [token, fetchBell]);

  useVisibilityAwarePoll(fetchBell, ADMIN_BACKGROUND_POLL_MS, Boolean(token));

  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      void loadWithSpinner();
      return;
    }
    if (wasOpen.current) {
      markAuthSeen();
      setSeenAt(new Date().toISOString());
    }
  }, [open, loadWithSpinner]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const empty = requests.length === 0 && authEvents.length === 0;

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center hover:bg-white/10 transition-colors group"
      >
        <Bell className="w-5 h-5 text-white/40 group-hover:text-white" />
        {badgeCount > 0 && (
          <span className="absolute top-2.5 right-2.5 min-w-[18px] h-[18px] px-1 bg-teal-500 rounded-full shadow-lg shadow-teal-500/50 flex items-center justify-center text-[10px] font-black text-white">
            {badgeCount > 9 ? "9+" : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-3 w-[min(92vw,380px)] z-50 rounded-2xl border border-white/10 bg-[#0F172A]/95 backdrop-blur-xl shadow-2xl shadow-black/40 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div>
              <div className="font-black text-sm tracking-tight text-white">Notifications</div>
              <div className="text-[10px] text-teal-400/80 font-bold uppercase tracking-widest">
                {requests.length > 0
                  ? `${requests.length} approval request${requests.length === 1 ? "" : "s"}`
                  : unseenAuth.length > 0
                    ? `${unseenAuth.length} new event${unseenAuth.length === 1 ? "" : "s"}`
                    : "Owner requests · bookings · sign-ins"}
              </div>
            </div>
          </div>

          <div className="max-h-[min(60vh,420px)] overflow-y-auto">
            {loading && empty ? (
              <div className="flex items-center justify-center py-12 text-white/40">
                <Loader2 className="w-6 h-6 animate-spin text-teal-500" />
              </div>
            ) : error ? (
              <div className="px-4 py-8 text-center text-sm text-red-300">{error}</div>
            ) : empty ? (
              <div className="px-4 py-10 text-center">
                <Bell className="w-10 h-10 mx-auto mb-3 text-white/15" />
                <div className="text-sm font-bold text-white/60">No notifications yet</div>
                <div className="text-xs text-white/35 mt-1">
                  Owner requests, cancellations, no-shows, registrations, and logins will appear here.
                </div>
              </div>
            ) : (
              <>
                {requests.length > 0 && (
                  <div className="border-b border-white/10">
                    <div className="px-4 pt-3 pb-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-400/90">
                      Owner requests
                    </div>
                    <ul className="divide-y divide-white/5">
                      {requests.map((req) => (
                        <li key={req.pending_id}>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              router.push("/dashboard/approvals?tab=pending&focus=queue");
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-white/5 transition-colors bg-amber-500/5"
                          >
                            <div className="flex gap-3">
                              <div className="mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-amber-500/20">
                                <ShieldCheck className="w-4 h-4 text-amber-400" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-sm font-bold leading-snug text-white">
                                    Approval requested
                                  </span>
                                  <span className="w-2 h-2 mt-1.5 rounded-full bg-amber-400 shrink-0" />
                                </div>
                                <p className="text-xs text-white/55 mt-1 leading-relaxed">
                                  {req.owner.full_name} wants “{req.shop.shop_name}” approved
                                  {req.shop.shop_address ? ` · ${req.shop.shop_address}` : ""}.
                                </p>
                                <div className="flex items-center gap-2 mt-2">
                                  <span className="text-[10px] font-bold text-white/30 uppercase tracking-wider">
                                    {formatWhen(req.submitted_at)}
                                  </span>
                                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400/90">
                                    {req.status === "under_review" ? "Under review" : "Pending"}
                                  </span>
                                  <span className="text-[10px] font-bold text-teal-400/80">
                                    Tap to review →
                                  </span>
                                </div>
                              </div>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {bookingEvents.length > 0 && (
                  <div className="border-b border-white/10">
                    <div className="px-4 pt-3 pb-1 text-[10px] font-black uppercase tracking-[0.2em] text-red-300/90">
                      Cancellations &amp; no-shows
                    </div>
                    <ul className="divide-y divide-white/5">
                      {bookingEvents.map((event) => {
                        const isNoShow = event.action_type === "BOOKING_NO_SHOW";
                        const unseen = !seenAt || event.created_at > seenAt;
                        const who = event.name || event.email || (isNoShow ? "A customer" : "A user");
                        const shop = event.shop_name ? ` at ${event.shop_name}` : "";
                        const body = isNoShow
                          ? `${who} did not arrive${shop}.`
                          : event.role === "owner"
                            ? `${who} cancelled a booking${shop}.`
                            : `${who} cancelled their booking${shop}.`;
                        return (
                          <li key={event.log_id}>
                            <button
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                router.push("/dashboard/logs?tab=bookings");
                              }}
                              className={`w-full text-left px-4 py-3 hover:bg-white/5 transition-colors ${
                                unseen ? "bg-red-500/5" : ""
                              }`}
                            >
                              <div className="flex gap-3">
                                <div className="mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-red-500/15">
                                  {isNoShow ? (
                                    <UserX className="w-4 h-4 text-red-400" />
                                  ) : (
                                    <CalendarOff className="w-4 h-4 text-red-400" />
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="text-sm font-bold leading-snug text-white">
                                      {isNoShow ? "Customer no-show" : "Booking cancelled"}
                                    </span>
                                    {unseen && (
                                      <span className="w-2 h-2 mt-1.5 rounded-full bg-red-400 shrink-0" />
                                    )}
                                  </div>
                                  <p className="text-xs text-white/55 mt-1 leading-relaxed">{body}</p>
                                  <div className="flex items-center gap-2 mt-2">
                                    <span className="text-[10px] font-bold text-white/30 uppercase tracking-wider">
                                      {formatWhen(event.created_at)}
                                    </span>
                                    <span className="text-[10px] font-bold text-teal-400/80">
                                      View bookings →
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {signInEvents.length > 0 && (
                  <div>
                    <div className="px-4 pt-3 pb-1 text-[10px] font-black uppercase tracking-[0.2em] text-teal-400/90">
                      Sign-ups &amp; logins
                    </div>
                    <ul className="divide-y divide-white/5">
                      {signInEvents.map((event) => {
                        const isRegister = event.action_type === "ACCOUNT_REGISTERED";
                        const unseen = !seenAt || event.created_at > seenAt;
                        const who = event.name || event.email || "A user";
                        const roleLabel = event.role || "user";
                        return (
                          <li key={event.log_id}>
                            <button
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                router.push("/dashboard/users");
                              }}
                              className={`w-full text-left px-4 py-3 hover:bg-white/5 transition-colors ${
                                unseen ? "bg-teal-500/5" : ""
                              }`}
                            >
                              <div className="flex gap-3">
                                <div
                                  className={`mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                    isRegister ? "bg-teal-500/20" : "bg-white/5"
                                  }`}
                                >
                                  {isRegister ? (
                                    <UserPlus className="w-4 h-4 text-teal-400" />
                                  ) : (
                                    <LogIn className="w-4 h-4 text-white/50" />
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="text-sm font-bold leading-snug text-white">
                                      {isRegister ? "New registration" : "User signed in"}
                                    </span>
                                    {unseen && (
                                      <span className="w-2 h-2 mt-1.5 rounded-full bg-teal-500 shrink-0" />
                                    )}
                                  </div>
                                  <p className="text-xs text-white/55 mt-1 leading-relaxed">
                                    {who} ({roleLabel})
                                    {event.email && event.name ? ` · ${event.email}` : ""}
                                    {event.method ? ` via ${event.method}` : ""}
                                  </p>
                                  <div className="flex items-center gap-2 mt-2">
                                    <span className="text-[10px] font-bold text-white/30 uppercase tracking-wider">
                                      {formatWhen(event.created_at)}
                                    </span>
                                    <span className="text-[10px] font-bold text-teal-400/80">
                                      View users →
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-white/10 bg-black/20 flex items-center justify-between gap-3">
            <Link
              href="/dashboard/approvals?tab=pending&focus=queue"
              onClick={() => setOpen(false)}
              className="text-[11px] font-bold text-amber-400/80 hover:text-amber-300 transition-colors"
            >
              Review shop requests →
            </Link>
            <Link
              href="/dashboard/logs?tab=bookings"
              onClick={() => setOpen(false)}
              className="text-[11px] font-bold text-white/40 hover:text-teal-400 transition-colors"
            >
              Booking logs →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
