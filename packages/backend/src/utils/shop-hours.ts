/** Philippines local time — used for map "Open now" and booking availability. */
export const SHOP_TIMEZONE = 'Asia/Manila';

/** Parse appointment time from API (UTC ISO preferred; bare local treated as Asia/Manila). */
export function parseShopLocalDateTime(raw: string): Date {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return new Date(NaN);
  if (/[zZ]$/.test(trimmed) || /[+-]\d{2}:\d{2}$/.test(trimmed)) {
    return new Date(trimmed);
  }
  const normalized = trimmed.includes('T') ? trimmed : `${trimmed}T00:00:00`;
  return new Date(`${normalized}+08:00`);
}

/** Calendar date YYYY-MM-DD in shop timezone. */
export function getShopLocalDateStr(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIMEZONE }).format(date);
}

/** Minutes from local midnight (0–1439) in shop timezone. */
export function getShopLocalMinutesFromMidnight(date: Date): number {
  const hm = new Intl.DateTimeFormat('en-GB', {
    timeZone: SHOP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  const [h, m] = hm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/** ISO bounds for querying appointments on a calendar day in shop timezone. */
export function getShopLocalDayBounds(dateStr: string): { startIso: string; endIso: string } {
  const start = new Date(`${dateStr}T00:00:00+08:00`);
  const end = new Date(`${dateStr}T23:59:59.999+08:00`);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

/** HH:mm label from minutes-from-midnight. */
export function formatShopLocalTimeLabel(minutesFromMidnight: number): string {
  const h = Math.floor(minutesFromMidnight / 60);
  const m = minutesFromMidnight % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const DEFAULT_BOOKING_OPEN = '08:00:00';
export const DEFAULT_BOOKING_CLOSE = '18:00:00';

type BookingShopHours = {
  is_closed?: boolean | null;
  open_time?: string | null;
  opening_time?: string | null;
  close_time?: string | null;
  closing_time?: string | null;
};

export function getBookingHoursError(
  scheduledDate: Date,
  durationMinutes: number,
  hours: BookingShopHours | null
): string | null {
  if (hours?.is_closed) return 'Shop is closed on this day';

  const open = hours?.open_time || hours?.opening_time || DEFAULT_BOOKING_OPEN;
  const close = hours?.close_time || hours?.closing_time || DEFAULT_BOOKING_CLOSE;
  const day = getShopLocalDateStr(scheduledDate);
  const opensAt = parseShopLocalDateTime(`${day}T${open}`).getTime();
  const closesAt = parseShopLocalDateTime(`${day}T${close}`).getTime();
  const startsAt = scheduledDate.getTime();

  if (startsAt < opensAt || startsAt >= closesAt) {
    return `Shop is only open between ${open} and ${close}`;
  }
  if (startsAt + durationMinutes * 60_000 > closesAt) {
    return `This booking would finish after the shop closes at ${close}. Choose an earlier time.`;
  }
  return null;
}

/** Concurrent wash limit for slot availability (matches booking POST validation). */
export function getShopWashingCapacity(shop: {
  washing_bays?: number | null;
  queue_capacity?: number | null;
} | null | undefined): number {
  const bays = shop?.washing_bays;
  if (typeof bays === 'number' && bays > 0) return bays;
  const cap = shop?.queue_capacity;
  if (typeof cap === 'number' && cap > 0) return cap;
  return 1;
}

/** How many customers may wait in the queue per bay. */
export const QUEUE_SLOTS_PER_BAY = 10;
export const DEFAULT_QUEUE_CAPACITY = 10;

export function getShopQueueCapacity(shop: {
  washing_bays?: number | null;
  queue_capacity?: number | null;
} | null | undefined): number {
  const cap = shop?.queue_capacity;
  if (typeof cap === 'number' && Number.isFinite(cap) && cap > 0) {
    return Math.floor(cap);
  }
  const bays = shop?.washing_bays;
  if (typeof bays === 'number' && Number.isFinite(bays) && bays > 0) {
    return Math.floor(bays) * QUEUE_SLOTS_PER_BAY;
  }
  return DEFAULT_QUEUE_CAPACITY;
}

export function getShopLocalDayAndTime(now = new Date()): { dayOfWeek: number; timeVal: number } {
  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: SHOP_TIMEZONE,
    weekday: 'short',
  }).format(now);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = weekdayMap[weekdayShort] ?? now.getUTCDay();

  const hm = new Intl.DateTimeFormat('en-GB', {
    timeZone: SHOP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  const [h, m] = hm.split(':').map(Number);
  const timeVal = (Number.isFinite(h) ? h : 0) * 100 + (Number.isFinite(m) ? m : 0);

  return { dayOfWeek, timeVal };
}

export function computeShopIsOpen(
  hours: Array<{
    day_of_week: number;
    is_closed?: boolean | null;
    opening_time?: string | null;
    closing_time?: string | null;
  }>,
  now = new Date()
): boolean {
  const { dayOfWeek, timeVal } = getShopLocalDayAndTime(now);
  const today = hours.find((h) => h.day_of_week === dayOfWeek);
  if (!today || today.is_closed || !today.opening_time || !today.closing_time) {
    return false;
  }
  try {
    const [openH, openM] = today.opening_time.split(':').map(Number);
    const [closeH, closeM] = today.closing_time.split(':').map(Number);
    const openVal = openH * 100 + openM;
    const closeVal = closeH * 100 + closeM;
    return timeVal >= openVal && timeVal <= closeVal;
  } catch {
    return false;
  }
}

/** Owner override: open | busy | closed. Hours only apply when manual_status is open. */
export type ShopManualStatus = 'open' | 'busy' | 'closed';

export function normalizeManualStatus(raw: unknown): ShopManualStatus {
  const v = String(raw || 'open').toLowerCase();
  if (v === 'busy' || v === 'closed') return v;
  return 'open';
}

/**
 * True when shop may accept advance bookings.
 * Busy pauses new bookings; Closed / outside hours still allow early booking
 * for a future slot within that day's open hours.
 */
export function shopAcceptsBookings(manualStatus: unknown): boolean {
  return normalizeManualStatus(manualStatus) !== 'busy';
}

/**
 * Effective open for map/dashboard badges.
 * - closed override → always closed
 * - busy → still "open" for display hours, but callers should also expose status
 * - open → follow operating hours
 */
export function computeEffectiveShopOpen(
  hours: Array<{
    day_of_week: number;
    is_closed?: boolean | null;
    opening_time?: string | null;
    closing_time?: string | null;
  }>,
  manualStatus: unknown,
  now = new Date()
): boolean {
  const status = normalizeManualStatus(manualStatus);
  if (status === 'closed') return false;
  if (!hours || hours.length === 0) return status === 'open';
  return computeShopIsOpen(hours, now);
}
