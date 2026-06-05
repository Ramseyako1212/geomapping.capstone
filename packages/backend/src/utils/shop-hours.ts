/** Philippines local time — used for map "Open now" and booking availability. */
export const SHOP_TIMEZONE = 'Asia/Manila';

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
