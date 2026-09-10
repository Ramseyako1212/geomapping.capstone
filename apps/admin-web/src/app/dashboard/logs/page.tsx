"use client";

import { Suspense, useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Activity, CalendarCheck, History, Loader2 } from "lucide-react";
import BookingLogsPanel from "@/components/admin-logs/BookingLogsPanel";
import SystemLogsPanel from "@/components/admin-logs/SystemLogsPanel";

type LogsTab = "bookings" | "system";

function ActivityLogsPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: LogsTab = searchParams.get("tab") === "system" ? "system" : "bookings";

  const setTab = useCallback(
    (next: LogsTab) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", next);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  return (
    <div className="dashboard-page animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 dashboard-page-header">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Activity size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Combined activity</span>
          </div>
          <h1 className="dashboard-title flex items-center gap-4">
            <History className="w-10 h-10 text-teal-400" />
            Activity Logs
          </h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            Booking logs · System activity
          </p>
        </div>

        <div className="flex p-1 rounded-2xl bg-white/5 border border-white/10">
          <button
            type="button"
            onClick={() => setTab("bookings")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black tracking-wide uppercase transition-all ${
              tab === "bookings"
                ? "bg-teal-500 text-white shadow-lg shadow-teal-500/30"
                : "text-white/45 hover:text-white"
            }`}
          >
            <CalendarCheck size={14} />
            Bookings
          </button>
          <button
            type="button"
            onClick={() => setTab("system")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black tracking-wide uppercase transition-all ${
              tab === "system"
                ? "bg-teal-500 text-white shadow-lg shadow-teal-500/30"
                : "text-white/45 hover:text-white"
            }`}
          >
            <History size={14} />
            System
          </button>
        </div>
      </div>

      {tab === "bookings" ? <BookingLogsPanel embedded /> : <SystemLogsPanel embedded />}
    </div>
  );
}

export default function ActivityLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <Loader2 className="w-12 h-12 animate-spin text-teal-500/50" />
        </div>
      }
    >
      <ActivityLogsPageInner />
    </Suspense>
  );
}
