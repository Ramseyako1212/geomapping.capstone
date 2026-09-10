'use client';

import { useState } from "react";
import { Clock, User, Car, CheckCircle, XCircle, AlertCircle, Phone, MapPin, UserCog, X, Star, ChevronUp, ChevronDown, Zap, Timer, LayoutGrid, List, RefreshCw, Loader2, Navigation } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useQueue, QueueItem } from "@/app/contexts/QueueContext";
import { useStaff, Staff } from "@/app/contexts/StaffContext";
import CustomerLocationModal from "./CustomerLocationModal";

export default function OperationsPage() {
  const router = useRouter();
  const queueContext = useQueue();
  const staffContext = useStaff();

  const [filter, setFilter] = useState<"all" | "waiting" | "in-progress" | "on-site" | "drying" | "completed">("all");
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedQueueItem, setSelectedQueueItem] = useState<QueueItem | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "tracker">("tracker");
  const [updating, setUpdating] = useState<string | null>(null);
  // Location modal
  const [locationModal, setLocationModal] = useState<{ queueId: string; customerName: string } | null>(null);

  const queue = queueContext.queue;
  const staff = staffContext.staff;

  const moveItem = async (index: number, direction: "up" | "down") => {
    try {
      await queueContext.reorderQueue(index, direction === "up" ? index - 1 : index + 1);
      toast.success("Queue reordered");
    } catch {
      toast.error("Failed to reorder queue");
    }
  };

  const togglePriority = (id: string) => {
    queueContext.togglePriority(id);
    toast.info("Priority updated");
  };

  const openAssignModal = (item: QueueItem) => {
    setSelectedQueueItem(item);
    setShowAssignModal(true);
  };

  const closeAssignModal = () => {
    setShowAssignModal(false);
    setSelectedQueueItem(null);
  };

  const assignWorkerAndStart = async (worker: Staff) => {
    if (!selectedQueueItem) return;
    setUpdating(selectedQueueItem.queue_id);
    try {
      await queueContext.updateStatus(selectedQueueItem.queue_id, 'in_service', worker.id);
      queueContext.assignWorker(selectedQueueItem.id, worker.name);
      toast.success(`Started service — assigned to ${worker.name}`);
      closeAssignModal();
    } catch (e: any) {
      toast.error(e.message || "Failed to assign worker");
    } finally {
      setUpdating(null);
    }
  };

  const handleStatusChange = async (item: QueueItem, newUiStatus: string) => {
    // Map UI select value to backend queue_status.
    // NOTE: 'no-show' (queue_status 'abandoned') is intentionally NOT included —
    // no-shows are detected automatically by the backend after the 5-minute
    // grace period. There is no manual "Mark as No-Show" UI control.
    const map: Record<string, QueueItem['queue_status']> = {
      'waiting': 'waiting',
      'on-site': 'called',
      'in-progress': 'in_service',
      'drying': 'drying',
      'completed': 'served',
    };
    const backendStatus = map[newUiStatus];
    if (!backendStatus || backendStatus === item.queue_status) return;

    if (newUiStatus === "completed") {
      const ok = confirm(`Mark service for ${item.customer} as complete?`);
      if (!ok) return;
    }

    setUpdating(item.queue_id);
    try {
      await queueContext.updateStatus(item.queue_id, backendStatus);
      toast.success("Status updated");
    } catch (e: any) {
      toast.error(e.message || "Failed to update status");
    } finally {
      setUpdating(null);
    }
  };

  const handleRefresh = async () => {
    await queueContext.refreshQueue();
    toast.success("Queue refreshed");
  };

  const getStatusColor = (status: QueueItem["status"]) => {
    switch (status) {
      case "waiting": return "bg-yellow-100 text-yellow-800";
      case "in-progress": return "bg-blue-100 text-blue-800";
      case "on-site": return "bg-purple-100 text-purple-800";
      case "drying": return "bg-cyan-100 text-cyan-800";
      case "completed": return "bg-green-100 text-green-800";
      case "no-show": return "bg-red-100 text-red-800";
      default: return "bg-gray-100 text-gray-800";
    }
  };

  const getStatusIcon = (status: QueueItem["status"]) => {
    switch (status) {
      case "waiting": return <Clock size={14} />;
      case "in-progress": return <AlertCircle size={14} />;
      case "on-site": return <MapPin size={14} />;
      case "drying": return <AlertCircle size={14} />;
      case "completed": return <CheckCircle size={14} />;
      case "no-show": return <XCircle size={14} />;
    }
  };

  const filteredQueue = filter === "all"
    ? queue
    : queue.filter(item => item.status === filter);

  const activeQueue = queue.filter(q =>
    q.status === "waiting" || q.status === "in-progress" || q.status === "on-site" || q.status === "drying"
  );

  return (
    <div className="space-y-6 animate-in">
      <div className="flex items-end justify-between border-b border-white/5 pb-4">
        <div>
          <h1 className="text-3xl font-black italic tracking-tighter uppercase text-white leading-none mb-1">Queue Matrix</h1>
          <p className="text-teal-400/80 text-[10px] font-bold tracking-[0.2em] uppercase">
            {queueContext.isLoading ? "Syncing nodes..." : `Active Nodes: ${queue.length} • Real-time Sync`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleRefresh}
            disabled={queueContext.isLoading}
            className="p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-teal-400 active:scale-95 transition-all shadow-lg backdrop-blur-md"
          >
            {queueContext.isLoading
              ? <Loader2 size={18} className="animate-spin" />
              : <RefreshCw size={18} />}
          </button>
          <div className="flex bg-slate-900/50 p-1.5 rounded-2xl border border-white/5 backdrop-blur-md">
            <button
              onClick={() => setViewMode("cards")}
              className={`p-2 rounded-xl transition-all ${viewMode === "cards" ? "bg-teal-500/20 text-teal-400 shadow-[0_0_15px_rgba(45,212,191,0.2)]" : "text-slate-500 hover:text-slate-300"}`}
            >
              <LayoutGrid size={18} />
            </button>
            <button
              onClick={() => setViewMode("tracker")}
              className={`p-2 rounded-xl transition-all ${viewMode === "tracker" ? "bg-teal-500/20 text-teal-400 shadow-[0_0_15px_rgba(45,212,191,0.2)]" : "text-slate-500 hover:text-slate-300"}`}
            >
              <List size={18} />
            </button>
          </div>
        </div>
      </div>

      {queueContext.bayStatus.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[10px] font-black text-white/40 tracking-[0.4em] uppercase">
              Washing bays ({queueContext.washingBays})
            </h2>
            <span className="text-[10px] text-white/30 font-bold">
              {queueContext.bufferMinutes} min buffer between jobs
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {queueContext.bayStatus.map((bay) => (
            <div
              key={bay.bay_id}
              className={`rounded-2xl border p-4 ${
                bay.is_used
                  ? 'bg-amber-500/10 border-amber-400/30'
                  : 'bg-teal-500/10 border-teal-400/30'
              }`}
            >
              <div className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-1">
                {bay.label}
              </div>
              <div className={`text-sm font-black ${bay.is_used ? 'text-amber-300' : 'text-teal-300'}`}>
                {bay.is_used ? 'In use' : 'Free'}
              </div>
              <div className="text-[11px] text-white/50 mt-1 truncate">
                {bay.is_used
                  ? `${bay.customer_label || 'Customer'}${
                      bay.occupied_until
                        ? ` · until ${new Date(bay.occupied_until).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}`
                        : ''
                    }`
                  : 'Ready for next wash'}
              </div>
            </div>
          ))}
          </div>
        </div>
      )}

      {/* Pending Requests Section */}
      {queueContext.pending.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 px-2">
            <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
            <h2 className="text-[10px] font-black text-white/40 tracking-[0.4em] uppercase">Pending Requests ({queueContext.pending.length})</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {queueContext.pending.map((item) => (
              <div key={item.queue_id} className="glass-card p-5 border-red-500/20 bg-red-500/5 hover:bg-red-500/10 transition-all group">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-red-500/20 flex items-center justify-center text-red-400">
                      <Clock size={20} />
                    </div>
                    <div>
                      <div className="font-bold text-slate-100">{item.customer}</div>
                      <div className="text-[10px] text-red-400 font-black uppercase tracking-widest mt-0.5">{item.time} Scheduled</div>
                    </div>
                  </div>
                  <div className="text-[9px] bg-slate-800 text-slate-400 px-2 py-1 rounded font-black tracking-tighter italic">#{item.id.slice(-4)}</div>
                </div>
                
                <div className="space-y-2 mb-5">
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <Car size={14} className="text-slate-500" />
                    {item.vehicle}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <Zap size={14} className="text-slate-500" />
                    {item.service}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button 
                    onClick={() => {
                      if (confirm("Accept this booking and add it to the queue?")) {
                        toast.promise(queueContext.confirmBooking(item.id), {
                          loading: 'Confirming booking...',
                          success: 'Booking confirmed and queued!',
                          error: (err) => err.message || 'Failed to confirm'
                        });
                      }
                    }}
                    className="bg-teal-500 hover:bg-teal-400 text-slate-950 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                  >
                    Accept
                  </button>
                  <button 
                    onClick={() => {
                      if (confirm("Are you sure you want to cancel this booking?")) {
                        toast.promise(queueContext.cancelBooking(item.id), {
                          loading: 'Cancelling...',
                          success: 'Booking cancelled',
                          error: (err) => err.message || 'Failed to cancel'
                        });
                      }
                    }}
                    className="bg-white/5 hover:bg-red-500/20 text-slate-400 hover:text-red-400 border border-white/5 hover:border-red-500/30 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error Banner */}
      {queueContext.error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl px-5 py-4 flex items-center gap-3">
          <AlertCircle className="text-red-400" size={20} />
          <div className="text-sm text-red-200 font-medium">
            System Fault: {queueContext.error} — <button onClick={handleRefresh} className="text-red-400 underline font-bold tracking-wide">Recalibrate</button>
          </div>
        </div>
      )}

      {/* Tracker View */}
      {viewMode === "tracker" && (
        <div className="bg-slate-900/40 rounded-3xl border border-white/5 overflow-hidden shadow-2xl backdrop-blur-xl">
          <div className="bg-black/40 px-5 py-3 border-b border-white/5 grid grid-cols-12 text-[9px] font-black text-slate-400 uppercase tracking-widest">
            <div className="col-span-1">ID</div>
            <div className="col-span-4">Entity</div>
            <div className="col-span-3">Duration</div>
            <div className="col-span-2">Task</div>
            <div className="col-span-2 text-right">Control</div>
          </div>
          <div className="divide-y divide-white/5">
            {activeQueue.map((item, index) => (
              <div key={item.queue_id} className={`px-5 py-4 grid grid-cols-12 items-center transition-colors hover:bg-white/5 ${item.isPriority ? "bg-amber-500/5" : ""}`}>
                <div className="col-span-1 font-black text-slate-500 text-lg italic">{String(item.queue_position).padStart(2, '0')}</div>
                <div className="col-span-4 truncate pr-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-100 text-sm truncate">{item.customer}</span>
                    {item.isPriority && <Zap size={12} className="fill-amber-400 text-amber-400 flex-shrink-0 drop-shadow-[0_0_5px_rgba(251,191,36,0.5)]" />}
                    {item.isWalkIn && <span className="text-[8px] bg-teal-500/20 text-teal-300 border border-teal-500/30 px-1.5 py-0.5 rounded uppercase font-black tracking-widest">Walk-in</span>}
                  </div>
                  <div className="text-[10px] text-slate-400 font-medium mt-0.5 truncate flex items-center gap-1.5">
                    <Car size={10} className="text-slate-500" />
                    {item.vehicle}
                  </div>
                </div>
                <div className="col-span-3 flex items-center gap-2">
                  <div className={`text-[10px] font-black px-2 py-1 rounded-lg tracking-wider ${item.waitDuration > 20 ? "bg-red-500/20 text-red-400 border border-red-500/30" : "bg-slate-800 text-slate-300 border border-slate-700"}`}>
                    {item.waitDuration}m
                  </div>
                  {item.status === "in-progress" && <div className="w-2 h-2 rounded-full bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.8)] animate-pulse" />}
                </div>
                <div className="col-span-2 text-[11px] font-bold text-slate-300 truncate">{item.service}{item.bayLabel ? ` · ${item.bayLabel}` : ''}</div>
                <div className="col-span-2 flex justify-end gap-1.5">
                  <button
                    onClick={() => moveItem(index, "up")}
                    className="p-1.5 hover:bg-white/10 rounded-xl text-slate-400 hover:text-teal-400 transition-colors"
                    disabled={index === 0}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    onClick={() => togglePriority(item.id)}
                    className={`p-1.5 hover:bg-white/10 rounded-xl transition-all ${item.isPriority ? "text-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.2)]" : "text-slate-400"}`}
                  >
                    <Zap size={16} className={item.isPriority ? "fill-amber-400" : ""} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {activeQueue.length === 0 && (
            <div className="py-12 text-center text-slate-500 text-sm font-medium">
              {queueContext.isLoading ? "Synchronizing matrices..." : "Queue currently void"}
            </div>
          )}
        </div>
      )}

      {/* Stats Row */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: "WAITING", val: queue.filter(q => q.status === "waiting").length, color: "text-amber-400", bg: "bg-amber-500/10", border: "border-amber-500/20" },
          { label: "ACTIVE", val: queue.filter(q => q.status === "in-progress").length, color: "text-teal-400", bg: "bg-teal-500/10", border: "border-teal-500/20" },
          { label: "DONE", val: queue.filter(q => q.status === "completed").length, color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
          { label: "DROPPED", val: queue.filter(q => q.status === "no-show").length, color: "text-red-400", bg: "bg-red-500/10", border: "border-red-500/20" }
        ].map((stat, i) => (
          <div key={i} className={`rounded-2xl p-4 border ${stat.border} ${stat.bg} backdrop-blur-md flex flex-col items-center justify-center`}>
            <div className={`text-2xl font-black ${stat.color}`}>{stat.val}</div>
            <div className="text-[8px] font-black text-slate-400 tracking-[0.2em] uppercase mt-1">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-hide">
        {(["all", "waiting", "in-progress", "on-site", "drying", "completed"] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-5 py-2.5 rounded-full text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all duration-300 ${filter === f ? "bg-teal-500 text-slate-950 shadow-[0_0_15px_rgba(45,212,191,0.4)]" : "bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200 border border-slate-700"
              }`}
          >
            {f === "all" ? `MATRIX (${queue.length})` : `${f.replace("-", " ")} (${queue.filter(q => q.status === f).length})`}
          </button>
        ))}
      </div>

      {/* Queue Cards */}
      <div className="space-y-4">
        {filteredQueue.map((item, index) => (
          <div
            key={item.queue_id}
            className={`bg-slate-900/40 backdrop-blur-xl rounded-3xl p-5 border transition-all duration-500 ${item.isPriority ? "border-amber-500/30 shadow-[0_0_20px_rgba(251,191,36,0.1)]" : "border-white/5 hover:border-white/10 shadow-xl"
              } ${updating === item.queue_id ? "opacity-50 scale-[0.98] blur-[1px] pointer-events-none" : ""}`}
          >
            <div className="flex items-start justify-between mb-5">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${item.isPriority ? "bg-amber-500/10 border-amber-500/30" : "bg-slate-800 border-slate-700"}`}>
                    <User size={24} className={item.isPriority ? "text-amber-400" : "text-slate-400"} />
                  </div>
                  {item.isPriority && (
                    <div className="absolute -top-2 -right-2 bg-amber-500 text-amber-950 rounded-xl p-1.5 shadow-lg">
                      <Zap size={12} className="fill-amber-950" />
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-bold text-slate-100 flex items-center gap-2 text-lg">
                    {item.customer}
                    {item.isWalkIn && <span className="text-[8px] font-black bg-teal-500/20 text-teal-300 border border-teal-500/30 px-1.5 py-0.5 rounded tracking-widest uppercase">Walk-in</span>}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1 font-medium">
                    <Car size={12} />
                    <span>{item.vehicle}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black tracking-widest uppercase border ${item.status === 'in-progress' ? 'bg-teal-500/10 text-teal-400 border-teal-500/20' :
                    item.status === 'waiting' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                      item.status === 'drying' ? 'bg-sky-500/10 text-sky-400 border-sky-500/20' :
                      item.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                        'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                  {getStatusIcon(item.status)}
                  {item.status.replace("-", " ")}
                </div>
                {item.status === "waiting" && (
                  <div className={`text-[10px] font-black flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${item.waitDuration > 20 ? "bg-red-500/10 text-red-400 border-red-500/20" : "bg-slate-800/50 text-slate-400 border-slate-700/50"
                    }`}>
                    <Clock size={10} />
                    {item.waitDuration}m Wait
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-5 p-4 rounded-2xl bg-black/20 border border-white/5">
              <div>
                <div className="text-[9px] font-black text-slate-500 tracking-widest uppercase mb-1">Service Task</div>
                <div className="text-sm font-bold text-slate-200">{item.service}{item.bayLabel ? ` · ${item.bayLabel}` : ''}</div>
              </div>
              <div>
                <div className="text-[9px] font-black text-slate-500 tracking-widest uppercase mb-1">Queue #{item.queue_position} • Sync Time</div>
                <div className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
                  <Clock size={12} className="text-teal-400" />
                  {item.time}
                </div>
              </div>
            </div>

            {item.status === "waiting" && (
              <div className="flex items-center justify-between rounded-2xl p-2 mb-4 border border-white/10 bg-white/5">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] px-3 flex items-center gap-1.5">
                  <Timer size={12} className="text-teal-400" /> Matrix Control
                </span>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => moveItem(index, "up")}
                    className="p-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-slate-300 transition-all disabled:opacity-30"
                    disabled={index === 0}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    onClick={() => moveItem(index, "down")}
                    className="p-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-slate-300 transition-all disabled:opacity-30"
                    disabled={index === queue.length - 1}
                  >
                    <ChevronDown size={16} />
                  </button>
                  <button
                    onClick={() => togglePriority(item.id)}
                    className={`p-2 border rounded-xl transition-all ${item.isPriority ? "bg-amber-500/20 border-amber-500/30 text-amber-400" : "bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700"}`}
                  >
                    <Zap size={16} className={item.isPriority ? "fill-amber-400" : ""} />
                  </button>
                </div>
              </div>
            )}

            {item.status === "waiting" && (
              <button
                className="w-full bg-gradient-to-r from-teal-500 to-emerald-400 hover:from-teal-400 hover:to-emerald-300 text-slate-950 rounded-2xl px-5 py-4 font-black text-sm flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(45,212,191,0.2)] mb-4 uppercase tracking-wider"
                onClick={() => openAssignModal(item)}
              >
                {updating === item.queue_id
                  ? <Loader2 size={18} className="animate-spin" />
                  : <UserCog size={18} />}
                Execute Assignment
              </button>
            )}

            {item.status === "in-progress" && (
              <div className="bg-teal-500/10 rounded-2xl px-5 py-4 mb-4 flex items-center justify-between border border-teal-500/20 backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-teal-500/20 rounded-xl flex items-center justify-center">
                    <User size={16} className="text-teal-400" />
                  </div>
                  <div>
                    <div className="text-[9px] font-black text-teal-400/70 uppercase tracking-widest">Active Operative</div>
                    <div className="text-sm font-bold text-teal-100">
                      {staff.find(w => w.assigned_task === item.queue_id)?.name || item.assignedWorker || "System Allocated"}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => openAssignModal(item)}
                  className="text-[10px] font-black bg-white/5 hover:bg-white/10 text-teal-400 px-3 py-2 rounded-xl border border-white/10 transition-colors uppercase tracking-wider"
                >
                  Override
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="relative">
                <select
                  value={item.status}
                  onChange={(e) => handleStatusChange(item, e.target.value)}
                  disabled={updating === item.queue_id}
                  className="w-full text-xs border border-slate-700 rounded-xl px-4 py-3 bg-slate-800/50 font-bold text-slate-200 appearance-none disabled:opacity-50 uppercase tracking-wider focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500/50 outline-none transition-all"
                >
                  <option value="waiting">⏳ Waiting</option>
                  <option value="on-site">📍 On Site</option>
                  <option value="in-progress">🔄 In Service</option>
                  <option value="drying">✨ Drying & Detailing</option>
                  <option value="completed">✅ Service Complete</option>
                </select>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <ChevronDown size={14} />
                </div>
              </div>
              {item.phone ? (
                <a
                  href={`tel:${item.phone}`}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl px-4 py-3 font-bold text-xs flex items-center justify-center gap-2 transition-all uppercase tracking-wider"
                >
                  <Phone size={14} className="text-teal-400" />
                  Contact
                </a>
              ) : (
                <button
                  disabled
                  className="bg-slate-900/50 text-slate-600 border border-slate-800/50 rounded-xl px-4 py-3 font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed uppercase tracking-wider"
                >
                  <Phone size={14} />
                  Offline
                </button>
              )}
            </div>

            {/* Track Location button — only for appointment-based entries */}
            {!item.isWalkIn && (
              <button
                onClick={() => setLocationModal({ queueId: item.queue_id, customerName: item.customer })}
                className="w-full mt-3 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/20 hover:border-violet-500/40 text-violet-300 rounded-2xl px-5 py-3 font-black text-xs flex items-center justify-center gap-2 transition-all uppercase tracking-wider"
              >
                <Navigation size={14} />
                Track Customer Location
              </button>
            )}
          </div>
        ))}
      </div>

      {filteredQueue.length === 0 && !queueContext.isLoading && (
        <div className="text-center py-20 px-6 rounded-3xl border border-white/5 bg-slate-900/30 backdrop-blur-md">
          <div className="w-20 h-20 bg-slate-800/50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-700">
            <Timer size={32} className="text-slate-600" />
          </div>
          <h3 className="text-lg font-black text-slate-300 tracking-tight">No Active Entities</h3>
          <p className="text-sm text-slate-500 mt-2">The current matrix view is void of operations.</p>
          <button onClick={handleRefresh} className="mt-6 bg-white/5 hover:bg-white/10 border border-white/10 text-teal-400 px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all">
            Force Sync
          </button>
        </div>
      )}

      {/* Assign Worker Modal */}
      {showAssignModal && selectedQueueItem && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 p-4" onClick={closeAssignModal}>
          <div className="bg-slate-900 rounded-[2rem] border border-white/10 w-full sm:w-[420px] max-h-[85vh] overflow-hidden flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-white/5 bg-slate-900/80 backdrop-blur-md">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-black text-white tracking-tight">Operative Assignment</h2>
                <button className="w-8 h-8 bg-white/5 hover:bg-white/10 rounded-full flex items-center justify-center text-slate-400 transition-colors" onClick={closeAssignModal}>
                  <X size={18} />
                </button>
              </div>
              <div className="bg-teal-500/10 rounded-2xl p-4 border border-teal-500/20">
                <div className="text-sm font-bold text-teal-100">{selectedQueueItem.customer}</div>
                <div className="text-[11px] font-medium text-teal-400 mt-1 flex items-center gap-1.5">
                  <Zap size={10} /> {selectedQueueItem.service} • {selectedQueueItem.vehicle}
                </div>
              </div>
            </div>

            <div className="overflow-y-auto p-6 space-y-4 flex-1">
              {staffContext.isLoading ? (
                <div className="text-center py-10 flex flex-col items-center">
                  <div className="relative w-12 h-12 mb-4">
                    <div className="absolute inset-0 border-2 border-teal-500/20 rounded-full"></div>
                    <div className="absolute inset-0 border-2 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
                  </div>
                  <div className="text-xs font-black text-slate-400 tracking-widest uppercase">Scanning Network...</div>
                </div>
              ) : staff.filter(w => w.status === "available").length > 0 ? (
                <>
                  <div className="text-[9px] font-black text-slate-500 tracking-[0.2em] uppercase mb-1">Available Operatives</div>
                  {staff.filter(w => w.status === "available").map(worker => (
                    <div key={worker.id} className="bg-white/5 border border-white/5 hover:border-teal-500/30 rounded-2xl p-4 transition-all group">
                      <div className="flex items-center gap-4 mb-4">
                        <div className="w-12 h-12 bg-gradient-to-br from-slate-700 to-slate-800 rounded-xl flex items-center justify-center relative shadow-inner border border-white/5">
                          <span className="text-slate-300 font-bold text-sm tracking-wider">{worker.avatar}</span>
                          <div className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-slate-900 shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
                        </div>
                        <div>
                          <div className="font-bold text-slate-100 group-hover:text-teal-400 transition-colors">{worker.name}</div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider font-bold mt-0.5">{worker.role}</div>
                          <div className="flex items-center gap-1 mt-1">
                            <Star size={10} className="fill-amber-400 text-amber-400" />
                            <span className="text-[10px] font-bold text-slate-400">{worker.productivity_score.toFixed(1)} Efficiency</span>
                          </div>
                        </div>
                      </div>
                      <button
                        className="w-full bg-teal-500/10 hover:bg-teal-500 text-teal-400 hover:text-slate-950 border border-teal-500/20 rounded-xl px-4 py-3 font-black text-[11px] flex items-center justify-center gap-2 uppercase tracking-widest transition-all"
                        onClick={() => assignWorkerAndStart(worker)}
                        disabled={!!updating}
                      >
                        {updating ? <Loader2 size={16} className="animate-spin" /> : <UserCog size={14} />}
                        Execute Directive
                      </button>
                    </div>
                  ))}
                </>
              ) : (
                <div className="text-center py-10">
                  <div className="w-16 h-16 bg-slate-800/50 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-slate-700">
                    <User size={24} className="text-slate-600" />
                  </div>
                  <div className="text-sm font-bold text-slate-400 mb-1">No operatives online.</div>
                  <button onClick={staffContext.refreshStaff} className="text-[10px] text-teal-400 font-black uppercase tracking-widest mt-2 hover:text-teal-300">
                    Refresh Matrix
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Customer Location Modal */}
      {locationModal && (
        <CustomerLocationModal
          queueId={locationModal.queueId}
          customerName={locationModal.customerName}
          onClose={() => setLocationModal(null)}
        />
      )}
    </div>
  );
}
