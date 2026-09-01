import { SupabaseClient } from '@supabase/supabase-js';
import {
  formatShopLocalTimeLabel,
  getShopLocalDateStr,
  getShopLocalDayBounds,
  getShopLocalMinutesFromMidnight,
  SHOP_TIMEZONE,
} from './shop-hours';
import {
  applySchedulingBuffer,
  collectBayOccupancy,
  countOverlappingBlocks,
  ensureShopBaysSynced,
  getShopBaySettings,
  holdEndForJob,
  listBayAvailability,
} from './bay-scheduling';

export interface TimeSlot {
  time: string;
  isAvailable: boolean;
  currentBookings: number;
  capacity: number;
  availableBays?: number;
  bays?: Array<{
    bay_id: string;
    bay_number: number;
    label: string;
    is_available: boolean;
  }>;
  reason?: string;
}

/**
 * Utility to discover available booking slots for a shop on a specific date.
 * All slot times and occupancy are computed in Asia/Manila (shop local time).
 */
export async function getAvailableSlots(
  supabase: SupabaseClient,
  shopId: string,
  dateStr: string, // YYYY-MM-DD (shop-local calendar date)
  intervalMinutes: number = 60,
  estimatedDuration: number = 60,
  excludeAppointmentId?: string
): Promise<TimeSlot[]> {
  // 1. Fetch Shop Operating Hours for that day
  const probe = new Date(`${dateStr}T12:00:00+08:00`);
  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: SHOP_TIMEZONE,
    weekday: 'short',
  }).format(probe);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = weekdayMap[weekdayShort] ?? probe.getUTCDay();

  const { data: hours, error: hoursErr } = await supabase
    .from('operating_hours')
    .select('*')
    .eq('shop_id', shopId)
    .eq('day_of_week', dayOfWeek)
    .maybeSingle();

  const DEFAULT_OPEN = '08:00:00';
  const DEFAULT_CLOSE = '18:00:00';

  if (hoursErr || !hours) {
    console.warn(
      `[booking-discovery] No operating_hours found for shop ${shopId} on day ${dayOfWeek}. Using default 08:00–18:00.`
    );
  } else if (hours.is_closed) {
    return [];
  }

  const effectiveOpen = hours?.open_time || hours?.opening_time || DEFAULT_OPEN;
  const effectiveClose = hours?.close_time || hours?.closing_time || DEFAULT_CLOSE;

  // 2. Fetch Shop Capacity (same rule as POST /bookings)
  const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shopId);
  const capacity = washingBays;

  // 3. Fetch occupancy blocks for that shop-local calendar day
  const { startIso, endIso } = getShopLocalDayBounds(dateStr);
  const dayStart = new Date(startIso);
  const dayEnd = new Date(endIso);
  const occupancyBlocks = applySchedulingBuffer(
    await collectBayOccupancy(
      supabase,
      shopId,
      dayStart,
      dayEnd,
      excludeAppointmentId ? { appointment_id: excludeAppointmentId } : undefined
    ),
    bufferMinutes
  );
  const bayRows = await ensureShopBaysSynced(supabase, shopId, capacity);

  const bookingsAtMinute = new Map<number, number>();

  occupancyBlocks.forEach((block) => {
    if (getShopLocalDateStr(block.start) !== dateStr) return;
    const duration = Math.max(
      1,
      Math.round((block.end.getTime() - block.start.getTime()) / 60000)
    );
    const startMins = getShopLocalMinutesFromMidnight(block.start);

    for (let i = 0; i < duration; i++) {
      const minute = startMins + i;
      if (minute >= 24 * 60) break;
      bookingsAtMinute.set(minute, (bookingsAtMinute.get(minute) || 0) + 1);
    }
  });

  // 4. Generate Slots (shop-local minutes)
  const [openH, openM] = effectiveOpen.split(':').map(Number);
  const [closeH, closeM] = effectiveClose.split(':').map(Number);
  const openMins = openH * 60 + openM;
  const closeMins = closeH * 60 + closeM;

  const now = new Date();
  const slots: TimeSlot[] = [];

  for (let startMins = openMins; startMins < closeMins; startMins += intervalMinutes) {
    const timeLabel = formatShopLocalTimeLabel(startMins);

    let maxBookingsInThisWindow = 0;
    let availableInThisWindow = true;

    for (let i = 0; i < estimatedDuration; i++) {
      const minute = startMins + i;
      const currentBookings = bookingsAtMinute.get(minute) || 0;
      maxBookingsInThisWindow = Math.max(maxBookingsInThisWindow, currentBookings);

      if (currentBookings >= capacity) {
        availableInThisWindow = false;
      }
      if (minute >= closeMins) {
        availableInThisWindow = false;
      }
    }

    const slotInstant = new Date(`${dateStr}T${timeLabel}:00+08:00`);
    const isPast = slotInstant.getTime() < now.getTime();
    const slotEnd = holdEndForJob(slotInstant, estimatedDuration, bufferMinutes);
    const overlapAtSlot = countOverlappingBlocks(occupancyBlocks, slotInstant, slotEnd);
    const availableBays = Math.max(0, capacity - overlapAtSlot);
    const bays = listBayAvailability(bayRows, occupancyBlocks, slotInstant, slotEnd, capacity);

    slots.push({
      time: timeLabel,
      isAvailable: !isPast && availableInThisWindow && overlapAtSlot < capacity,
      currentBookings: maxBookingsInThisWindow,
      capacity,
      availableBays,
      bays,
      reason: isPast
        ? 'Past time'
        : !availableInThisWindow
          ? startMins + estimatedDuration > closeMins
            ? 'Past closing time'
            : 'Fully booked'
          : undefined,
    });
  }

  return slots;
}
