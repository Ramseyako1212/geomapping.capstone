import { SupabaseClient } from '@supabase/supabase-js';

export interface TimeSlot {
  time: string;
  isAvailable: boolean;
  currentBookings: number;
  capacity: number;
  reason?: string;
}

/**
 * Utility to discover available booking slots for a shop on a specific date.
 */
export async function getAvailableSlots(
  supabase: SupabaseClient,
  shopId: string,
  dateStr: string, // YYYY-MM-DD
  intervalMinutes: number = 60,
  estimatedDuration: number = 60 // Added estimated duration in minutes
): Promise<TimeSlot[]> {
  // 1. Fetch Shop Operating Hours for that day
  const date = new Date(dateStr);
  const dayOfWeek = date.getDay(); // 0(Sun) - 6(Sat)

  const { data: hours, error: hoursErr } = await supabase
    .from('operating_hours')
    .select('*')
    .eq('shop_id', shopId)
    .eq('day_of_week', dayOfWeek)
    .maybeSingle();

  // ── Fallback: if no operating_hours row exists for this day, use a sensible
  // default (8 AM – 6 PM, open). This prevents the booking screen from hanging
  // for shops that haven't configured their schedule yet.
  const DEFAULT_OPEN  = '08:00:00';
  const DEFAULT_CLOSE = '18:00:00';

  if (hoursErr || !hours) {
    // No row at all → treat as open with default hours
    console.warn(
      `[booking-discovery] No operating_hours found for shop ${shopId} on day ${dayOfWeek}. Using default 08:00–18:00.`
    );
  } else if (hours.is_closed) {
    // Explicitly marked closed
    return [];
  }

  const effectiveOpen  = hours?.open_time  || hours?.opening_time  || DEFAULT_OPEN;
  const effectiveClose = hours?.close_time || hours?.closing_time  || DEFAULT_CLOSE;

  // 2. Fetch Shop Capacity
  const { data: shop, error: shopErr } = await supabase
    .from('shop_profiles')
    .select('queue_capacity, washing_bays')
    .eq('shop_id', shopId)
    .single();

  // Use washing_bays as the true concurrency limit (how many cars worked on simultaneously)
  // Fall back to queue_capacity then to 1 if neither is set
  const capacity = shop?.washing_bays ?? shop?.queue_capacity ?? 1;


  // 3. Fetch Existing Bookings for that day
  const startOfDay = `${dateStr}T00:00:00Z`;
  const endOfDay = `${dateStr}T23:59:59Z`;

  const { data: appointments, error: apptErr } = await supabase
    .from('appointments')
    .select('scheduled_datetime, service_id, services(estimated_duration_minutes)')
    .eq('shop_id', shopId)
    .gte('scheduled_datetime', startOfDay)
    .lte('scheduled_datetime', endOfDay)
    .in('status', ['booked', 'confirmed', 'in_progress']);

  // Pre-calculate busy-ness for every minute of the day to handle overlaps
  const bookingsAtMinute = new Map<number, number>();

  appointments?.forEach(appt => {
    const start = new Date(appt.scheduled_datetime);
    const duration = (appt.services as any)?.estimated_duration_minutes || 60;
    
    // Minutes from start of day
    const startMins = start.getUTCHours() * 60 + start.getUTCMinutes();
    for (let i = 0; i < duration; i++) {
      const minute = startMins + i;
      bookingsAtMinute.set(minute, (bookingsAtMinute.get(minute) || 0) + 1);
    }
  });

  // 4. Generate Slots
  const openTime  = effectiveOpen;   // HH:mm:ss
  const closeTime = effectiveClose;

  const [openH, openM] = openTime.split(':').map(Number);
  const [closeH, closeM] = closeTime.split(':').map(Number);

  let current = new Date(date);
  current.setHours(openH, openM, 0, 0);

  const end = new Date(date);
  end.setHours(closeH, closeM, 0, 0);

  const now = new Date();
  const slots: TimeSlot[] = [];

  while (current < end) {
    const timeLabel = current.toTimeString().substring(0, 5);
    const startMins = current.getHours() * 60 + current.getMinutes();
    
    let maxBookingsInThisWindow = 0;
    let availableInThisWindow = true;

    // Check every minute if adding THIS service (with its duration) exceeds capacity
    for (let i = 0; i < estimatedDuration; i++) {
      const minute = startMins + i;
      const currentBookings = bookingsAtMinute.get(minute) || 0;
      
      if (currentBookings >= capacity) {
        availableInThisWindow = false;
        maxBookingsInThisWindow = Math.max(maxBookingsInThisWindow, currentBookings);
      }
      
      // Also ensure the service doesn't run past shop closing time
      if (minute >= (closeH * 60 + closeM)) {
        availableInThisWindow = false;
      }
    }

    const isPast = current < now;

    slots.push({
      time: timeLabel,
      isAvailable: !isPast && availableInThisWindow,
      currentBookings: maxBookingsInThisWindow, // Showing max bookings in that window
      capacity: capacity,
      reason: isPast ? 'Past time' : (!availableInThisWindow ? (startMins + estimatedDuration > (closeH * 60 + closeM) ? 'Past closing time' : 'Fully booked') : undefined)
    });

    current.setMinutes(current.getMinutes() + intervalMinutes);
  }

  return slots;
}
