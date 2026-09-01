"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Loader2, Megaphone, Calendar, Users, Zap, Info } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import {
  ADMIN_BACKGROUND_POLL_MS,
  useVisibilityAwarePoll,
} from "@/lib/useVisibilityAwarePoll";

export type AdminNotification = {
  notification_id: string;
  title: string;
  body: string;
  type: string;
  is_read: boolean;
  created_at: string;
};

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = Date.now();
  const diffMs = now - d.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function iconForType(type: string) {
  switch (type) {
    case "announcement":
      return Megaphone;
    case "appointment":
      return Calendar;
    case "queue":
      return Users;
    case "loyalty":
      return Zap;
    default:
      return Info;
  }
}

function linkForNotification(n: AdminNotification): string | null {
  const hay = `${n.title} ${n.body}`.toLowerCase();
  if (
    hay.includes("shop registration") ||
    hay.includes("submitted for approval") ||
    hay.includes("carwash shops")
  ) {
    return "/dashboard/approvals";
  }
  if (hay.includes("announcement") || n.type === "announcement") {
    return "/dashboard/announcements";
  }
  if (hay.includes("booking") || n.type === "appointment") {
    return "/dashboard/bookings";
  }
  if (hay.includes("maintenance") || hay.includes("lockdown")) {
    return "/dashboard/settings/maintenance";
  }
  return null;
}

export default function AdminNotificationBell() {
  const { token } = useAuth();
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch("/notifications", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load notifications");
        return;
      }
      setError("");
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
    } catch {
      setError("Could not reach notification service");
    }
  }, [token]);

  const loadWithSpinner = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    await fetchNotifications();
    setLoading(false);
  }, [fetchNotifications, token]);

  useEffect(() => {
    if (token) void fetchNotifications();
  }, [token, fetchNotifications]);

  useVisibilityAwarePoll(fetchNotifications, ADMIN_BACKGROUND_POLL_MS, Boolean(token));

  useEffect(() => {
    if (!open) return;
    void loadWithSpinner();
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

  const markRead = async (id: string) => {
    if (!token) return;
    await apiFetch(`/notifications/${id}/read`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    });
    setNotifications((prev) =>
      prev.map((n) => (n.notification_id === id ? { ...n, is_read: true } : n))
    );
  };

  const markAllRead = async () => {
    if (!token) return;
    await apiFetch("/notifications/read-all", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const handleNotificationClick = async (n: AdminNotification) => {
    if (!n.is_read) await markRead(n.notification_id);
    const href = linkForNotification(n);
    setOpen(false);
    if (href) router.push(href);
  };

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
        {unreadCount > 0 && (
          <span className="absolute top-2.5 right-2.5 min-w-[18px] h-[18px] px-1 bg-teal-500 rounded-full shadow-lg shadow-teal-500/50 flex items-center justify-center text-[10px] font-black text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-3 w-[min(92vw,380px)] z-50 rounded-2xl border border-white/10 bg-[#0F172A]/95 backdrop-blur-xl shadow-2xl shadow-black/40 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div>
              <div className="font-black text-sm tracking-tight text-white">Notifications</div>
              <div className="text-[10px] text-teal-400/80 font-bold uppercase tracking-widest">
                {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
              </div>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="flex items-center gap-1.5 text-[11px] font-bold text-teal-400 hover:text-teal-300 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[min(60vh,420px)] overflow-y-auto">
            {loading && notifications.length === 0 ? (
              <div className="flex items-center justify-center py-12 text-white/40">
                <Loader2 className="w-6 h-6 animate-spin text-teal-500" />
              </div>
            ) : error ? (
              <div className="px-4 py-8 text-center text-sm text-red-300">{error}</div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Bell className="w-10 h-10 mx-auto mb-3 text-white/15" />
                <div className="text-sm font-bold text-white/60">No notifications yet</div>
                <div className="text-xs text-white/35 mt-1">
                  You&apos;ll be alerted when owners submit shop registrations or system events occur.
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-white/5">
                {notifications.map((n) => {
                  const Icon = iconForType(n.type);
                  const href = linkForNotification(n);
                  return (
                    <li key={n.notification_id}>
                      <button
                        type="button"
                        onClick={() => void handleNotificationClick(n)}
                        className={`w-full text-left px-4 py-3 hover:bg-white/5 transition-colors ${
                          !n.is_read ? "bg-teal-500/5" : ""
                        }`}
                      >
                        <div className="flex gap-3">
                          <div
                            className={`mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              !n.is_read ? "bg-teal-500/20" : "bg-white/5"
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 ${
                                !n.is_read ? "text-teal-400" : "text-white/40"
                              }`}
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`text-sm font-bold leading-snug ${
                                  !n.is_read ? "text-white" : "text-white/70"
                                }`}
                              >
                                {n.title}
                              </span>
                              {!n.is_read && (
                                <span className="w-2 h-2 mt-1.5 rounded-full bg-teal-500 shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-white/45 mt-1 line-clamp-2 leading-relaxed">
                              {n.body}
                            </p>
                            <div className="flex items-center gap-2 mt-2">
                              <span className="text-[10px] font-bold text-white/30 uppercase tracking-wider">
                                {formatWhen(n.created_at)}
                              </span>
                              {href && (
                                <span className="text-[10px] font-bold text-teal-400/80">
                                  Tap to open →
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-white/10 bg-black/20">
            <Link
              href="/dashboard/announcements"
              onClick={() => setOpen(false)}
              className="text-[11px] font-bold text-white/40 hover:text-teal-400 transition-colors"
            >
              Send announcements →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
