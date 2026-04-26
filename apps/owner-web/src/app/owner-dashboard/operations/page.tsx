'use client';

import { useState, useEffect } from "react";
import { Clock, User, Car, CheckCircle, XCircle, AlertCircle, Phone, MapPin, Navigation, UserCog, X, Star, ChevronUp, ChevronDown, Zap, Timer, MoreVertical, LayoutGrid, List, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useQueue } from "@/app/contexts/QueueContext";
import { useStaff } from "@/app/contexts/StaffContext";

interface QueueItem {
  id: string;
  customer: string;
  vehicle: string;
  service: string;
  time: string;
  status: "waiting" | "in-progress" | "on-site" | "completed" | "no-show";
  location: string;
  distance: string;
  phone: string;
  waitDuration: number;
  isPriority?: boolean;
  assignedWorker?: string;
}

interface Worker {
  id: string;
  name: string;
  status: "available" | "busy" | "offline" | "break";
  currentTask?: string;
  tasksCompleted: number;
  rating: number;
}

export default function OperationsPage() {
  const router = useRouter();
  const queueContext = useQueue();
  const staffContext = useStaff();
  const [filter, setFilter] = useState<"all" | "waiting" | "in-progress" | "on-site" | "completed">("all");
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedQueueItem, setSelectedQueueItem] = useState<QueueItem | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "tracker">("tracker");

  const queue = queueContext.queue;
  const staff = staffContext.staff;

  useEffect(() => {
    const interval = setInterval(() => {
      // Update wait duration
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  const moveItem = (index: number, direction: "up" | "down") => {
    queueContext.reorderQueue(index, direction === "up" ? index - 1 : index + 1);
    toast.success("Queue reordered");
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

  const assignWorker = (worker: Worker) => {
    if (selectedQueueItem) {
      queueContext.updateStatus(selectedQueueItem.id, "in-progress");
      queueContext.assignWorker(selectedQueueItem.id, worker.name);
      toast.success(`Assigned to ${worker.name}`);
      closeAssignModal();
    }
  };

  const getWorkerStatusColor = (status: Worker["status"]) => {
    switch (status) {
      case "available":
        return "bg-green-100 text-green-700";
      case "busy":
        return "bg-orange-100 text-orange-700";
      case "break":
        return "bg-purple-100 text-purple-700";
      case "offline":
        return "bg-gray-100 text-gray-500";
    }
  };

  const getStatusColor = (status: QueueItem["status"]) => {
    switch (status) {
      case "waiting":
        return "bg-yellow-100 text-yellow-800";
      case "in-progress":
        return "bg-blue-100 text-blue-800";
      case "on-site":
        return "bg-purple-100 text-purple-800";
      case "completed":
        return "bg-green-100 text-green-800";
      case "no-show":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getStatusIcon = (status: QueueItem["status"]) => {
    switch (status) {
      case "waiting":
        return <Clock size={14} />;
      case "in-progress":
        return <AlertCircle size={14} />;
      case "on-site":
        return <MapPin size={14} />;
      case "completed":
        return <CheckCircle size={14} />;
      case "no-show":
        return <XCircle size={14} />;
    }
  };

  const updateStatus = (id: string, newStatus: QueueItem["status"]) => {
    queueContext.updateStatus(id, newStatus);
  };

  const filteredQueue = filter === "all"
    ? queue
    : queue.filter(item => item.status === filter);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 mb-1">Queue Management</h1>
          <p className="text-sm text-gray-500">Live Operation Dashboard</p>
        </div>
        <div className="flex bg-gray-100 p-1 rounded-xl">
          <button
            onClick={() => setViewMode("cards")}
            className={`p-1.5 rounded-lg transition-all ${viewMode === "cards" ? "bg-white text-teal-600 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
          >
            <LayoutGrid size={20} />
          </button>
          <button
            onClick={() => setViewMode("tracker")}
            className={`p-1.5 rounded-lg transition-all ${viewMode === "tracker" ? "bg-white text-teal-600 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
          >
            <List size={20} />
          </button>
        </div>
      </div>

      {/* Tracker View */}
      {viewMode === "tracker" && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
          <div className="bg-gray-50 px-4 py-2 border-b border-gray-200 grid grid-cols-12 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
            <div className="col-span-1">#</div>
            <div className="col-span-4">Customer</div>
            <div className="col-span-3">Wait</div>
            <div className="col-span-2">Service</div>
            <div className="col-span-2 text-right">Action</div>
          </div>
          <div className="divide-y divide-gray-100">
            {queue.filter(q => q.status === "waiting" || q.status === "in-progress").map((item, index) => (
              <div key={item.id} className={`px-4 py-3 grid grid-cols-12 items-center ${item.isPriority ? "bg-amber-50" : ""}`}>
                <div className="col-span-1 font-bold text-gray-400">{index + 1}</div>
                <div className="col-span-4 truncate">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-gray-900 text-sm truncate">{item.customer}</span>
                    {item.isPriority && <Zap size={10} className="fill-amber-400 text-amber-400 flex-shrink-0" />}
                  </div>
                  <div className="text-[10px] text-gray-500 truncate">{item.vehicle}</div>
                </div>
                <div className="col-span-3 flex items-center gap-1.5">
                  <div className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${item.waitDuration > 20 ? "bg-red-100 text-red-600" : "bg-gray-100 text-gray-600"}`}>
                    {item.waitDuration}m
                  </div>
                  {item.status === "in-progress" && <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></div>}
                </div>
                <div className="col-span-2 text-[10px] font-semibold text-gray-500 truncate">{item.service}</div>
                <div className="col-span-2 flex justify-end gap-1">
                  <button
                    onClick={() => moveItem(index, "up")}
                    className="p-1 hover:bg-gray-100 rounded text-gray-400 active:text-teal-600"
                    disabled={index === 0}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    onClick={() => togglePriority(item.id)}
                    className={`p-1 hover:bg-gray-100 rounded active:scale-95 transition-all ${item.isPriority ? "text-amber-500" : "text-gray-400"}`}
                  >
                    <Zap size={16} className={item.isPriority ? "fill-amber-500" : ""} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {queue.filter(q => q.status === "waiting" || q.status === "in-progress").length === 0 && (
            <div className="py-8 text-center text-gray-500 text-sm italic">Queue is currently empty</div>
          )}
        </div>
      )}

      {/* Stats Row */}
      <div className="grid grid-cols-4 gap-2">
        <div className="bg-white rounded-xl p-3 border border-gray-200 text-center">
          <div className="text-xl font-bold text-gray-900">{queue.filter(q => q.status === "waiting").length}</div>
          <div className="text-[10px] text-gray-600">Waiting</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-gray-200 text-center">
          <div className="text-xl font-bold text-blue-600">{queue.filter(q => q.status === "in-progress").length}</div>
          <div className="text-[10px] text-gray-600">Active</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-gray-200 text-center">
          <div className="text-xl font-bold text-green-600">{queue.filter(q => q.status === "completed").length}</div>
          <div className="text-[10px] text-gray-600">Done</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-gray-200 text-center">
          <div className="text-xl font-bold text-red-600">{queue.filter(q => q.status === "no-show").length}</div>
          <div className="text-[10px] text-gray-600">No-Show</div>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-hide">
        <button
          onClick={() => setFilter("all")}
          className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all active:scale-95 ${
            filter === "all"
              ? "bg-teal-500 text-white shadow-md"
              : "bg-white text-gray-700 border border-gray-300"
          }`}
        >
          All ({queue.length})
        </button>
        <button
          onClick={() => setFilter("waiting")}
          className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all active:scale-95 ${
            filter === "waiting"
              ? "bg-teal-500 text-white shadow-md"
              : "bg-white text-gray-700 border border-gray-300"
          }`}
        >
          Waiting ({queue.filter(q => q.status === "waiting").length})
        </button>
        <button
          onClick={() => setFilter("in-progress")}
          className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all active:scale-95 ${
            filter === "in-progress"
              ? "bg-teal-500 text-white shadow-md"
              : "bg-white text-gray-700 border border-gray-300"
          }`}
        >
          Active ({queue.filter(q => q.status === "in-progress").length})
        </button>
        <button
          onClick={() => setFilter("completed")}
          className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all active:scale-95 ${
            filter === "completed"
              ? "bg-teal-500 text-white shadow-md"
              : "bg-white text-gray-700 border border-gray-300"
          }`}
        >
          Completed ({queue.filter(q => q.status === "completed").length})
        </button>
      </div>

      {/* Queue List - Card style */}
      <div className="space-y-3">
        {filteredQueue.map((item, index) => (
          <div key={item.id} className={`bg-white rounded-2xl p-4 border transition-all ${item.isPriority ? "border-amber-300 ring-1 ring-amber-100" : "border-gray-200 shadow-sm"}`}>
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="w-12 h-12 bg-teal-100 rounded-full flex items-center justify-center">
                    <User size={20} className="text-teal-600" />
                  </div>
                  {item.isPriority && (
                    <div className="absolute -top-1 -right-1 bg-amber-400 text-white rounded-full p-1 ring-2 ring-white">
                      <Zap size={10} className="fill-white" />
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-bold text-gray-900 flex items-center gap-1.5">
                    {item.customer}
                    {item.isPriority && <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full uppercase tracking-tighter">VIP</span>}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-600">
                    <Car size={12} />
                    <span>{item.vehicle}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold ${getStatusColor(item.status)}`}>
                  {getStatusIcon(item.status)}
                  <span className="capitalize">{item.status.replace("-", " ")}</span>
                </div>
                {item.status === "waiting" && (
                  <div className={`text-[10px] font-bold flex items-center gap-1 px-2 py-0.5 rounded-lg border ${item.waitDuration > 20 ? "bg-red-50 text-red-600 border-red-100" : "bg-gray-50 text-gray-500 border-gray-100"}`}>
                    <Clock size={10} />
                    {item.waitDuration}m Wait
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs text-gray-500 mb-0.5">Service Type</div>
                <div className="text-sm font-semibold text-gray-900">{item.service}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500 mb-0.5">Check-in Time</div>
                <div className="text-sm font-semibold text-gray-900 flex items-center gap-1">
                  <Clock size={12} />
                  {item.time}
                </div>
              </div>
            </div>

            {item.status === "waiting" && (
              <div className="flex items-center justify-between bg-gray-50 rounded-xl p-2 mb-3 border border-dashed border-gray-300">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest px-2 flex items-center gap-1">
                  <Timer size={10} /> Live Tracking
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => moveItem(index, "up")}
                    className="p-1.5 bg-white border border-gray-200 rounded-lg text-gray-400 hover:text-teal-600 active:scale-95 transition-all shadow-sm disabled:opacity-30"
                    disabled={index === 0}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    onClick={() => moveItem(index, "down")}
                    className="p-1.5 bg-white border border-gray-200 rounded-lg text-gray-400 hover:text-teal-600 active:scale-95 transition-all shadow-sm disabled:opacity-30"
                    disabled={index === queue.length - 1}
                  >
                    <ChevronDown size={16} />
                  </button>
                  <button
                    onClick={() => togglePriority(item.id)}
                    className={`p-1.5 bg-white border rounded-lg active:scale-95 transition-all shadow-sm ${item.isPriority ? "border-amber-400 text-amber-500" : "border-gray-200 text-gray-400"}`}
                  >
                    <Zap size={16} className={item.isPriority ? "fill-amber-500" : ""} />
                  </button>
                </div>
              </div>
            )}

            {(item.status === "in-progress" || item.waitDuration > 15) && (
              <div className="bg-blue-50 rounded-xl p-3 mb-3 border border-blue-100">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 flex-1 min-w-0">
                    <MapPin size={16} className="text-blue-600 mt-0.5 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-blue-900 truncate">{item.location}</div>
                      <div className="text-[10px] text-blue-600 mt-0.5">{item.distance} away</div>
                    </div>
                  </div>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.location)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-blue-500 text-white rounded-lg px-3 py-2 font-semibold text-xs flex items-center gap-1.5 active:scale-95 transition-transform flex-shrink-0"
                  >
                    <Navigation size={14} />
                    Navigate
                  </a>
                </div>
              </div>
            )}

            {item.status === "waiting" ? (
              <button className="w-full bg-teal-600 hover:bg-teal-700 text-white rounded-xl px-4 py-3 font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all mb-2 shadow-sm" onClick={() => openAssignModal(item)}>
                <UserCog size={18} />
                Assign & Start Wash
              </button>
            ) : item.status === "in-progress" ? (
              <div className="bg-purple-50 rounded-xl px-4 py-3 mb-2 flex items-center justify-between border border-purple-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-purple-200 rounded-full flex items-center justify-center">
                    <User size={14} className="text-purple-700" />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-purple-600 uppercase tracking-tighter">Active Worker</div>
                    <div className="text-sm font-bold text-purple-900">{item.assignedWorker || "Assigning..."}</div>
                  </div>
                </div>
                <button
                  onClick={() => openAssignModal(item)}
                  className="text-[10px] font-bold bg-white text-purple-700 px-2.5 py-1.5 rounded-lg border border-purple-200 active:scale-95 transition-all"
                >
                  Switch
                </button>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <select
                value={item.status}
                onChange={(e) => updateStatus(item.id, e.target.value as QueueItem["status"])}
                className="text-sm border-2 border-gray-100 rounded-xl px-3 py-2.5 bg-white font-semibold text-gray-900 active:scale-95 transition-transform appearance-none"
              >
                <option value="waiting">⏳ Waiting</option>
                <option value="in-progress">🔄 In Progress</option>
                <option value="on-site">📍 On-Site</option>
                <option value="completed">✅ Completed</option>
                <option value="no-show">❌ No-Show</option>
              </select>
              <button className="bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl px-3 py-2.5 font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all">
                <Phone size={16} />
                Call Customer
              </button>
            </div>
          </div>
        ))}
      </div>

      {filteredQueue.length === 0 && (
        <div className="text-center py-12">
          <div className="text-4xl mb-3">📋</div>
          <div className="text-gray-500">No customers in this queue</div>
        </div>
      )}

      {/* Assign Worker Modal */}
      {showAssignModal && selectedQueueItem && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-end sm:items-center justify-center z-50 p-4" onClick={closeAssignModal}>
          <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full sm:w-[400px] max-h-[85vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="sticky top-0 bg-white border-b border-gray-200 px-5 py-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-lg font-bold text-gray-900">Assign Worker</h2>
                <button className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-200 active:scale-95 transition-all" onClick={closeAssignModal}>
                  <X size={18} />
                </button>
              </div>
              {/* Task Info */}
              <div className="bg-purple-50 rounded-xl p-3 border border-purple-100">
                <div className="flex items-center gap-2 mb-1">
                  <User size={14} className="text-purple-600" />
                  <div className="text-sm font-bold text-purple-900">{selectedQueueItem.customer}</div>
                </div>
                <div className="flex items-center gap-4 text-xs text-purple-700">
                  <div className="flex items-center gap-1">
                    <Car size={12} />
                    <span>{selectedQueueItem.vehicle}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Clock size={12} />
                    <span>{selectedQueueItem.time}</span>
                  </div>
                </div>
                <div className="mt-1 text-xs font-semibold text-purple-800">{selectedQueueItem.service}</div>
              </div>
            </div>

            {/* Worker List */}
            <div className="overflow-y-auto p-5 space-y-3" style={{ maxHeight: 'calc(85vh - 180px)' }}>
              {staff.filter(w => w.status === "available").length > 0 && (
                <div>
                  <div className="text-xs font-bold text-gray-500 uppercase mb-2">Available Now</div>
                  {staff.filter(w => w.status === "available").map(worker => (
                    <div key={worker.id} className="bg-white border-2 border-gray-200 rounded-xl p-4 mb-2 active:scale-[0.98] transition-transform">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-gradient-to-br from-teal-100 to-teal-200 rounded-full flex items-center justify-center relative">
                            <User size={20} className="text-teal-600" />
                            <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-green-500 rounded-full border-2 border-white"></div>
                          </div>
                          <div>
                            <div className="font-bold text-gray-900">{worker.name}</div>
                            <div className="flex items-center gap-1 mt-0.5">
                              <Star size={12} className="fill-amber-400 text-amber-400" />
                              <span className="text-xs font-semibold text-gray-700">{worker.rating.toFixed(1)}</span>
                              <span className="text-xs text-gray-400">•</span>
                              <span className="text-xs text-gray-600">{worker.tasksCompleted} tasks</span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <button
                        className="w-full bg-teal-500 hover:bg-teal-600 text-white rounded-xl px-4 py-3 font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all"
                        onClick={() => assignWorker(worker)}
                      >
                        <UserCog size={16} />
                        Assign to {worker.name.split(' ')[0]}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {staff.filter(w => w.status === "busy").length > 0 && (
                <div>
                  <div className="text-xs font-bold text-gray-500 uppercase mb-2">Currently Busy</div>
                  {staff.filter(w => w.status === "busy").map(worker => (
                    <div key={worker.id} className="bg-orange-50 border-2 border-orange-100 rounded-xl p-4 mb-2 opacity-75">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-gradient-to-br from-orange-100 to-orange-200 rounded-full flex items-center justify-center relative">
                            <User size={20} className="text-orange-600" />
                            <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-orange-500 rounded-full border-2 border-white"></div>
                          </div>
                          <div>
                            <div className="font-bold text-gray-900">{worker.name}</div>
                            <div className="flex items-center gap-1 mt-0.5">
                              <Star size={12} className="fill-amber-400 text-amber-400" />
                              <span className="text-xs font-semibold text-gray-700">{worker.rating.toFixed(1)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <button
                        className="w-full bg-gray-300 text-gray-500 rounded-xl px-4 py-3 font-bold text-sm flex items-center justify-center gap-2 cursor-not-allowed"
                        disabled
                      >
                        <Clock size={16} />
                        Busy
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
