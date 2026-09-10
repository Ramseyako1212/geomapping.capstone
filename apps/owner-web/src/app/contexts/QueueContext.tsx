'use client';

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import supabase from '@/lib/supabase';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

// ── The canonical QueueItem shape used by the UI ──────────────────────────
export interface QueueItem {
  // IDs
  queue_id: string;          // real DB queue_id
  id: string;                // alias for queue_id (UI compat)
  appointment_id?: string | null;
  walkin_id?: string | null;

  // Display
  customer: string;          // full_name or customer_name
  vehicle: string;           // plate_number + vehicle_type
  service: string;           // service_name
  time: string;              // joined_at formatted
  phone: string;
  location: string;
  distance: string;

  // Status — using backend vocab
  queue_status: 'waiting' | 'called' | 'in_service' | 'drying' | 'served' | 'abandoned';
  // Mapped to UI vocab for the existing UI components
  status: 'waiting' | 'in-progress' | 'on-site' | 'drying' | 'completed' | 'no-show';

  queue_position: number;
  waitDuration: number;
  isPriority?: boolean;
  isWalkIn?: boolean;
  assignedWorker?: string;
  serviceDurationMinutes?: number;
  bayLabel?: string | null;
}

export interface BayStatusItem {
  bay_id: string;
  bay_number: number;
  label: string;
  is_used: boolean;
  occupied_until: string | null;
  customer_label: string | null;
  source: 'appointment' | 'walkin' | null;
}

interface QueueContextType {
  queue: QueueItem[];
  pending: QueueItem[];
  isLoading: boolean;
  error: string | null;
  shopId: string | null;
  bayStatus: BayStatusItem[];
  washingBays: number;
  bufferMinutes: number;

  refreshQueue: () => Promise<void>;

  // Actions (call API, then refresh)
  confirmBooking: (appointment_id: string) => Promise<void>;
  cancelBooking: (appointment_id: string) => Promise<void>;
  updateStatus: (queue_id: string, newQueueStatus: QueueItem['queue_status'], employee_id?: string) => Promise<void>;
  reorderQueue: (fromIndex: number, toIndex: number) => Promise<void>;

  // Local-only helpers (non-persisted, UI feel)
  togglePriority: (id: string) => void;
  assignWorker: (id: string, workerName: string) => void;

  // Legacy aliases so existing components don't break.
  // Note: markNoShow has been removed — no-shows are now detected automatically
  // by the backend (5-minute grace period after the scheduled time).
  addWalkIn: (customer: any) => void;
  submitWalkIn: (payload: {
    customer_name: string;
    customer_contact?: string;
    plate_number?: string;
    vehicle_type?: string;
    service_id: string;
    bay_id?: string | null;
  }) => Promise<void>;
  markArrived: (id: string) => void;
  startService: (id: string) => void;
  completeService: (id: string, pointsAwarded?: number) => void;
  toggleVIP: (id: string) => void;
}

// ── Map backend queue_status → UI status ─────────────────────────────────
function mapQueueStatus(qs: string): QueueItem['status'] {
  switch (qs) {
    case 'waiting': return 'waiting';
    case 'called':  return 'on-site';
    case 'in_service': return 'in-progress';
    case 'drying': return 'drying';
    case 'served':  return 'completed';
    case 'abandoned': return 'no-show';
    default: return 'waiting';
  }
}

// ── Map UI status → backend queue_status ─────────────────────────────────
function mapUiStatus(us: string): QueueItem['queue_status'] {
  switch (us) {
    case 'waiting':     return 'waiting';
    case 'on-site':     return 'called';
    case 'in-progress': return 'in_service';
    case 'drying':      return 'drying';
    case 'completed':   return 'served';
    case 'no-show':     return 'abandoned';
    default: return 'waiting';
  }
}

// ── Format a raw backend queue entry → QueueItem ─────────────────────────
function formatEntry(raw: any): QueueItem {
  const appt = raw.appointments;
  const walkin = raw.walk_ins;

  const isWalkIn = !!raw.walkin_id;

  // Customer name
  let customer = 'Unknown';
  if (appt?.customer_profile?.full_name) customer = appt.customer_profile.full_name;
  else if (walkin?.customer_name) customer = walkin.customer_name;

  // Phone
  let phone = '';
  if (appt?.customer_profile?.contact_number) phone = appt.customer_profile.contact_number;
  else if (walkin?.customer_contact) phone = walkin.customer_contact;

  // Vehicle
  const plate = appt?.plate_number || walkin?.plate_number || '';
  const vtype = appt?.vehicle_type || walkin?.vehicle_type || '';
  const vehicle = [plate, vtype].filter(Boolean).join(' — ') || 'N/A';

  // Service
  const service = appt?.services?.service_name || walkin?.services?.service_name || '—';
  const serviceDurationMinutes = appt?.services?.estimated_duration_minutes
    ?? walkin?.services?.estimated_duration_minutes
    ?? 60;

  // Time — joined_at
  const joined = raw.joined_at ? new Date(raw.joined_at) : new Date();
  const timeStr = joined.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });

  // Wait duration in minutes
  const waitDuration = Math.round((Date.now() - joined.getTime()) / 60000);

  const qs = raw.queue_status as QueueItem['queue_status'];
  const bay = appt?.shop_bays || walkin?.shop_bays;
  const bayLabel = bay
    ? String(bay.label || `Bay ${bay.bay_number}`)
    : null;

  return {
    queue_id: raw.queue_id,
    id: raw.queue_id,
    appointment_id: raw.appointment_id ?? null,
    walkin_id: raw.walkin_id ?? null,
    customer,
    vehicle,
    service,
    time: timeStr,
    phone,
    location: '',
    distance: '',
    queue_status: qs,
    status: mapQueueStatus(qs),
    queue_position: raw.queue_position ?? 999,
    waitDuration: Math.max(0, waitDuration),
    isWalkIn,
    serviceDurationMinutes,
    bayLabel,
  };
}

// ── Format a raw backend appointment → QueueItem (as a pending booking) ──
function formatPending(raw: any): QueueItem {
  const customer = raw.customer_profile?.full_name || 'Customer';
  const phone = raw.customer_profile?.contact_number || '';
  const plate = raw.plate_number || '';
  const vtype = raw.vehicle_type || '';
  const vehicle = [plate, vtype].filter(Boolean).join(' — ') || 'Pending Vehicle';
  const service = raw.services?.service_name || '—';
  
  const scheduled = raw.scheduled_datetime ? new Date(raw.scheduled_datetime) : new Date();
  const timeStr = scheduled.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });

  return {
    queue_id: `pending-${raw.appointment_id}`,
    id: raw.appointment_id,
    appointment_id: raw.appointment_id,
    customer,
    vehicle,
    service,
    time: timeStr,
    phone,
    location: '',
    distance: '',
    queue_status: 'waiting', // default for pending
    status: 'waiting',
    queue_position: 0,
    waitDuration: 0,
    isWalkIn: false,
  };
}

const QueueContext = createContext<QueueContextType | undefined>(undefined);

export function QueueProvider({ children }: { children: ReactNode }) {
  const { token, user } = useAuth();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [pending, setPending] = useState<QueueItem[]>([]);
  const [shopId, setShopId] = useState<string | null>(null);
  const [bayStatus, setBayStatus] = useState<BayStatusItem[]>([]);
  const [washingBays, setWashingBays] = useState(1);
  const [bufferMinutes, setBufferMinutes] = useState(5);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Fetch queue from API ──────────────────────────────────────────────
  const refreshQueue = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/owner/queue`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to fetch queue');
      }
      const data = await res.json();
      setShopId(data.shop_id ?? null);
      setBayStatus(Array.isArray(data.bay_status) ? data.bay_status : []);
      setWashingBays(Number(data.washing_bays) || 1);
      setBufferMinutes(Number(data.buffer_minutes) || 5);
      const formatted: QueueItem[] = (data.queue ?? []).map(formatEntry);
      const pendingFormatted: QueueItem[] = (data.pending ?? []).map(formatPending);
      
      // Sort by position
      formatted.sort((a, b) => a.queue_position - b.queue_position);
      setQueue(formatted);
      setPending(pendingFormatted);
    } catch (e: any) {
      setError(e.message);
      console.error('[QueueContext] fetch error:', e);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  // ── Initial load + poll fallback every 5s ────────────────────────────
  useEffect(() => {
    if (!token || user?.role !== 'owner') return;
    refreshQueue();
    const interval = setInterval(refreshQueue, 5000);
    return () => clearInterval(interval);
  }, [token, user?.role, refreshQueue]);

  // ── Supabase Realtime subscription ───────────────────────────────────
  useEffect(() => {
    if (!shopId) return;

    const channel = supabase
      .channel(`queue:shop:${shopId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue',
          filter: `shop_id=eq.${shopId}`,
        },
        (payload) => {
          console.log('[QueueContext] Realtime event:', payload.eventType);
          // Re-fetch on any DB change to get the full joined data
          refreshQueue();
        }
      )
      .subscribe((status) => {
        console.log('[QueueContext] Realtime subscription status:', status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [shopId, refreshQueue]);

  // ── Update queue entry status (calls API) ────────────────────────────
  const updateStatus = useCallback(async (
    queue_id: string,
    newQueueStatus: QueueItem['queue_status'],
    employee_id?: string
  ) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/owner/queue/${queue_id}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ queue_status: newQueueStatus, employee_id }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to update status');
      }
      // Optimistic local update
      setQueue(prev =>
        prev.map(item =>
          item.queue_id === queue_id
            ? { ...item, queue_status: newQueueStatus, status: mapQueueStatus(newQueueStatus) }
            : item
        )
      );
      // Realtime will trigger a refresh; also force one in case realtime is slow
      setTimeout(refreshQueue, 1000);
    } catch (e: any) {
      setError(e.message);
      console.error('[QueueContext] updateStatus error:', e);
      throw e;
    }
  }, [token, refreshQueue]);

  // ── Reorder queue (calls API) ─────────────────────────────────────────
  const reorderQueue = useCallback(async (fromIndex: number, toIndex: number) => {
    if (!token) return;
    const item = queue[fromIndex];
    if (!item) return;

    const newPosition = (queue[toIndex]?.queue_position) ?? toIndex + 1;

    try {
      const res = await fetch(`${API_URL}/owner/queue/${item.queue_id}/reorder`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ new_position: newPosition }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to reorder');
      }
      // Optimistic local reorder
      setQueue(prev => {
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return next;
      });
      setTimeout(refreshQueue, 1000);
    } catch (e: any) {
      setError(e.message);
      console.error('[QueueContext] reorderQueue error:', e);
    }
  }, [token, queue, refreshQueue]);

  // ── Local-only helpers ────────────────────────────────────────────────
  const togglePriority = useCallback((id: string) => {
    setQueue(prev =>
      prev.map(item =>
        item.id === id ? { ...item, isPriority: !item.isPriority } : item
      )
    );
  }, []);

  const assignWorker = useCallback((id: string, workerName: string) => {
    setQueue(prev =>
      prev.map(item =>
        item.id === id ? { ...item, assignedWorker: workerName } : item
      )
    );
  }, []);

  // ── Legacy stubs so operations/page.tsx doesn't need changes ─────────
  const addWalkIn = useCallback((_customer: any) => {
    refreshQueue();
  }, [refreshQueue]);

  const submitWalkIn = useCallback(async (payload: {
    customer_name: string;
    customer_contact?: string;
    plate_number?: string;
    vehicle_type?: string;
    service_id: string;
    bay_id?: string | null;
  }) => {
    if (!token) throw new Error('Not signed in');
    const res = await fetch(`${API_URL}/owner/queue/walkin`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.conflict_warning || 'Failed to add walk-in');
    }
    await refreshQueue();
  }, [token, refreshQueue]);

  const markArrived = useCallback((id: string) => {
    updateStatus(id, 'called');
  }, [updateStatus]);

  // markNoShow removed — backend auto-detects no-shows after the 5-minute
  // grace period (see queue-worker.ts and owner-queue.ts grace-period cleanup).

  const startService = useCallback((id: string) => {
    updateStatus(id, 'in_service');
  }, [updateStatus]);

  const completeService = useCallback((id: string, _pointsAwarded?: number) => {
    updateStatus(id, 'served');
  }, [updateStatus]);

  const toggleVIP = useCallback((id: string) => {
    setQueue(prev =>
      prev.map(item =>
        item.id === id ? { ...item, isPriority: !item.isPriority } : item
      )
    );
  }, []);

  const confirmBooking = useCallback(async (appointment_id: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/bookings/${appointment_id}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'confirmed' }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to confirm booking');
      }
      refreshQueue();
    } catch (e: any) {
      setError(e.message);
      throw e;
    }
  }, [token, refreshQueue]);

  const cancelBooking = useCallback(async (appointment_id: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/bookings/${appointment_id}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to cancel booking');
      }
      refreshQueue();
    } catch (e: any) {
      setError(e.message);
      throw e;
    }
  }, [token, refreshQueue]);

  return (
    <QueueContext.Provider value={{
      queue,
      pending,
      isLoading,
      error,
      shopId,
      bayStatus,
      washingBays,
      bufferMinutes,
      refreshQueue,
      confirmBooking,
      cancelBooking,
      updateStatus,
      reorderQueue,
      togglePriority,
      assignWorker,
      addWalkIn,
      submitWalkIn,
      markArrived,
      startService,
      completeService,
      toggleVIP,
    }}>
      {children}
    </QueueContext.Provider>
  );
}

export function useQueue() {
  const context = useContext(QueueContext);
  if (context === undefined) {
    throw new Error('useQueue must be used within a QueueProvider');
  }
  return context;
}
