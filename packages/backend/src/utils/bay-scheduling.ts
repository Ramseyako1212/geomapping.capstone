import { SupabaseClient } from '@supabase/supabase-js';
import { getShopWashingCapacity } from './shop-hours';

export interface ShopBayRow {
  bay_id: string;
  shop_id: string;
  bay_number: number;
  label: string | null;
  is_active: boolean;
}

export interface BayOccupancyBlock {
  bay_id: string | null;
  start: Date;
  end: Date;
  source: 'appointment' | 'walkin';
  source_id: string;
  customer_label: string;
  service_name?: string;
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

function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && aEnd > bStart;
}

function isMissingBaySchema(error: unknown): boolean {
  const msg = String((error as any)?.message ?? '').toLowerCase();
  return (
    msg.includes('shop_bays') ||
    msg.includes('bay_id') ||
    msg.includes('bay_buffer_minutes') ||
    msg.includes('does not exist') ||
    msg.includes('could not find')
  );
}

export async function getShopBaySettings(
  supabase: SupabaseClient,
  shopId: string
): Promise<{ washingBays: number; bufferMinutes: number }> {
  const { data, error } = await supabase
    .from('shop_profiles')
    .select('washing_bays, queue_capacity, bay_buffer_minutes')
    .eq('shop_id', shopId)
    .maybeSingle();

  if (error && !isMissingBaySchema(error)) throw error;

  const washingBays = getShopWashingCapacity(data);
  const bufferMinutes =
    typeof (data as any)?.bay_buffer_minutes === 'number'
      ? Math.max(0, (data as any).bay_buffer_minutes)
      : 5;

  return { washingBays, bufferMinutes };
}

/** Ensure shop_bays rows 1..N exist when schema is available. */
export async function ensureShopBaysSynced(
  supabase: SupabaseClient,
  shopId: string,
  washingBays: number
): Promise<ShopBayRow[]> {
  const count = Math.max(1, washingBays);

  const { data: existing, error: fetchErr } = await supabase
    .from('shop_bays')
    .select('*')
    .eq('shop_id', shopId)
    .order('bay_number', { ascending: true });

  if (fetchErr) {
    if (isMissingBaySchema(fetchErr)) return [];
    throw fetchErr;
  }

  const rows = (existing ?? []) as ShopBayRow[];
  const existingNumbers = new Set(rows.map((r) => r.bay_number));

  for (let n = 1; n <= count; n++) {
    if (!existingNumbers.has(n)) {
      const { error: insErr } = await supabase.from('shop_bays').insert({
        shop_id: shopId,
        bay_number: n,
        label: `Bay ${n}`,
        is_active: true,
      });
      if (insErr && !isMissingBaySchema(insErr)) throw insErr;
    }
  }

  // Deactivate bays above count (keep history rows).
  const toDeactivate = rows.filter((r) => r.bay_number > count && r.is_active);
  for (const bay of toDeactivate) {
    await supabase.from('shop_bays').update({ is_active: false }).eq('bay_id', bay.bay_id);
  }

  // Reactivate bays within count.
  const toActivate = rows.filter((r) => r.bay_number <= count && !r.is_active);
  for (const bay of toActivate) {
    await supabase.from('shop_bays').update({ is_active: true }).eq('bay_id', bay.bay_id);
  }

  const { data: refreshed, error: refreshErr } = await supabase
    .from('shop_bays')
    .select('*')
    .eq('shop_id', shopId)
    .eq('is_active', true)
    .order('bay_number', { ascending: true });

  if (refreshErr) {
    if (isMissingBaySchema(refreshErr)) return [];
    throw refreshErr;
  }

  return (refreshed ?? []) as ShopBayRow[];
}

export async function collectBayOccupancy(
  supabase: SupabaseClient,
  shopId: string,
  windowStart: Date,
  windowEnd: Date,
  exclude?: { appointment_id?: string; walkin_id?: string }
): Promise<BayOccupancyBlock[]> {
  const blocks: BayOccupancyBlock[] = [];

  const { data: appts, error: apptErr } = await supabase
    .from('appointments')
    .select(
      `
      appointment_id,
      scheduled_datetime,
      bay_id,
      status,
      customer_profile ( full_name ),
      services ( service_name, estimated_duration_minutes )
    `
    )
    .eq('shop_id', shopId)
    .gte('scheduled_datetime', windowStart.toISOString())
    .lte('scheduled_datetime', windowEnd.toISOString())
    .in('status', ['booked', 'confirmed', 'in_progress']);

  if (apptErr && !isMissingBaySchema(apptErr)) throw apptErr;

  for (const row of appts ?? []) {
    if (exclude?.appointment_id && row.appointment_id === exclude.appointment_id) continue;
    const start = new Date(row.scheduled_datetime);
    const duration = (row as any).services?.estimated_duration_minutes ?? 60;
    const end = new Date(start.getTime() + duration * 60000);
    blocks.push({
      bay_id: row.bay_id ?? null,
      start,
      end,
      source: 'appointment',
      source_id: row.appointment_id,
      customer_label: (row as any).customer_profile?.full_name ?? 'Customer',
      service_name: (row as any).services?.service_name,
    });
  }

  const { data: walkins, error: walkErr } = await supabase
    .from('walk_ins')
    .select(
      `
      walkin_id,
      bay_id,
      status,
      customer_name,
      entry_datetime,
      scheduled_start,
      services ( service_name, estimated_duration_minutes )
    `
    )
    .eq('shop_id', shopId)
    .in('status', ['waiting', 'in_progress'])
    .gte('entry_datetime', windowStart.toISOString());

  if (walkErr && !isMissingBaySchema(walkErr)) throw walkErr;

  for (const row of walkins ?? []) {
    if (exclude?.walkin_id && row.walkin_id === exclude.walkin_id) continue;
    const startRaw = row.scheduled_start ?? row.entry_datetime;
    const start = new Date(startRaw);
    const duration = (row as any).services?.estimated_duration_minutes ?? 60;
    const end = new Date(start.getTime() + duration * 60000);
    if (end < windowStart || start > windowEnd) continue;
    blocks.push({
      bay_id: row.bay_id ?? null,
      start,
      end,
      source: 'walkin',
      source_id: row.walkin_id,
      customer_label: row.customer_name ?? 'Walk-in',
      service_name: (row as any).services?.service_name,
    });
  }

  return blocks;
}

export function countOverlappingBlocks(
  blocks: BayOccupancyBlock[],
  start: Date,
  end: Date
): number {
  let count = 0;
  for (const block of blocks) {
    if (overlaps(block.start, block.end, start, end)) count++;
  }
  return count;
}

/** Pick the lowest-numbered bay free for [start, end + buffer]. */
export async function assignBayForInterval(
  supabase: SupabaseClient,
  shopId: string,
  start: Date,
  durationMinutes: number,
  options?: {
    preferredBayId?: string | null;
    exclude?: { appointment_id?: string; walkin_id?: string };
  }
): Promise<string | null> {
  const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shopId);
  const bays = await ensureShopBaysSynced(supabase, shopId, washingBays);
  if (bays.length === 0) return null;

  const end = new Date(start.getTime() + (durationMinutes + bufferMinutes) * 60000);
  const windowStart = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const windowEnd = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  const blocks = await collectBayOccupancy(supabase, shopId, windowStart, windowEnd, options?.exclude);

  const totalOverlap = countOverlappingBlocks(blocks, start, end);
  if (totalOverlap >= washingBays) return null;

  if (options?.preferredBayId) {
    const preferred = bays.find((b) => b.bay_id === options.preferredBayId);
    if (preferred) {
      const bayBlocked = blocks.some(
        (b) =>
          b.bay_id === preferred.bay_id &&
          overlaps(b.start, b.end, start, end)
      );
      if (!bayBlocked) return preferred.bay_id;
    }
  }

  for (const bay of bays) {
    const bayBlocked = blocks.some(
      (b) => b.bay_id === bay.bay_id && overlaps(b.start, b.end, start, end)
    );
    if (!bayBlocked) return bay.bay_id;
  }

  return null;
}

export async function getBayStatusBoard(
  supabase: SupabaseClient,
  shopId: string,
  atTime: Date = new Date()
): Promise<{ bays: BayStatusItem[]; washing_bays: number; buffer_minutes: number }> {
  const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shopId);
  const bayRows = await ensureShopBaysSynced(supabase, shopId, washingBays);

  const windowStart = new Date(atTime.getTime() - 12 * 60 * 60 * 1000);
  const windowEnd = new Date(atTime.getTime() + 12 * 60 * 60 * 1000);
  const blocks = await collectBayOccupancy(supabase, shopId, windowStart, windowEnd);

  const items: BayStatusItem[] = bayRows.map((bay) => {
    const label = bay.label?.trim() || `Bay ${bay.bay_number}`;
    const activeBlock = blocks.find(
      (b) =>
        b.bay_id === bay.bay_id &&
        overlaps(b.start, b.end, atTime, new Date(atTime.getTime() + 60000))
    );

    return {
      bay_id: bay.bay_id,
      bay_number: bay.bay_number,
      label,
      is_used: !!activeBlock,
      occupied_until: activeBlock ? activeBlock.end.toISOString() : null,
      customer_label: activeBlock?.customer_label ?? null,
      source: activeBlock?.source ?? null,
    };
  });

  return { bays: items, washing_bays: washingBays, buffer_minutes: bufferMinutes };
}

/** Free bays for a proposed walk-in / booking window (for owner picker). */
export async function getAvailableBaysForWindow(
  supabase: SupabaseClient,
  shopId: string,
  start: Date,
  durationMinutes: number
): Promise<
  Array<{
    bay_id: string;
    bay_number: number;
    label: string;
    is_available: boolean;
  }>
> {
  const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shopId);
  const bayRows = await ensureShopBaysSynced(supabase, shopId, washingBays);
  const end = new Date(start.getTime() + (durationMinutes + bufferMinutes) * 60000);
  const windowStart = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const windowEnd = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  const blocks = await collectBayOccupancy(supabase, shopId, windowStart, windowEnd);

  const totalOverlap = countOverlappingBlocks(blocks, start, end);
  const poolFull = totalOverlap >= washingBays;

  return bayRows.map((bay) => {
    const label = bay.label?.trim() || `Bay ${bay.bay_number}`;
    const bayBlocked = blocks.some(
      (b) => b.bay_id === bay.bay_id && overlaps(b.start, b.end, start, end)
    );
    return {
      bay_id: bay.bay_id,
      bay_number: bay.bay_number,
      label,
      is_available: !poolFull && !bayBlocked,
    };
  });
}
