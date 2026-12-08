import { SupabaseClient } from '@supabase/supabase-js';
import { getShopWashingCapacity } from './shop-hours';
import { getBookedServiceDuration } from './service-catalog';
import {
  applySchedulingBuffer,
  countOverlappingBlocks,
  holdEndForJob,
  intervalsOverlap,
  listBayAvailability,
  pickFreeBayId,
  type BayOption,
} from './bay-scheduling-core';

export {
  applySchedulingBuffer,
  countOverlappingBlocks,
  holdEndForJob,
  intervalsOverlap,
  listBayAvailability,
  pickFreeBayId,
  withShopBayLock,
  isExclusionViolation,
} from './bay-scheduling-core';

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

  const toDeactivate = rows.filter((r) => r.bay_number > count && r.is_active);
  for (const bay of toDeactivate) {
    await supabase.from('shop_bays').update({ is_active: false }).eq('bay_id', bay.bay_id);
  }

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
  const fetchStart = new Date(windowStart.getTime() - 12 * 60 * 60 * 1000);

  const { data: appts, error: apptErr } = await supabase
    .from('appointments')
    .select(
      `
      appointment_id,
      scheduled_datetime,
      bay_id,
      status,
      notes,
      customer_profile ( full_name ),
      services ( service_name, estimated_duration_minutes )
    `
    )
    .eq('shop_id', shopId)
    .gte('scheduled_datetime', fetchStart.toISOString())
    .lte('scheduled_datetime', windowEnd.toISOString())
    .in('status', ['booked', 'confirmed', 'in_progress']);

  if (apptErr && !isMissingBaySchema(apptErr)) throw apptErr;

  for (const row of appts ?? []) {
    if (exclude?.appointment_id && row.appointment_id === exclude.appointment_id) continue;
    const start = new Date(row.scheduled_datetime);
    const service = Array.isArray(row.services) ? row.services[0] : row.services;
    const duration = getBookedServiceDuration(row.notes, service?.estimated_duration_minutes ?? 60);
    const end = new Date(start.getTime() + duration * 60000);
    if (end < windowStart || start > windowEnd) continue;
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
      notes,
      services ( service_name, estimated_duration_minutes )
    `
    )
    .eq('shop_id', shopId)
    .in('status', ['waiting', 'in_progress'])
    .gte('entry_datetime', fetchStart.toISOString());

  if (walkErr && !isMissingBaySchema(walkErr)) throw walkErr;

  for (const row of walkins ?? []) {
    if (exclude?.walkin_id && row.walkin_id === exclude.walkin_id) continue;
    const startRaw = row.scheduled_start ?? row.entry_datetime;
    const start = new Date(startRaw);
    const duration = getBookedServiceDuration(
      (row as any).notes,
      (row as any).services?.estimated_duration_minutes ?? 60
    );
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

async function occupancyForScheduling(
  supabase: SupabaseClient,
  shopId: string,
  start: Date,
  end: Date,
  bufferMinutes: number,
  exclude?: { appointment_id?: string; walkin_id?: string }
) {
  const windowStart = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const windowEnd = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  const raw = await collectBayOccupancy(supabase, shopId, windowStart, windowEnd, exclude);
  return applySchedulingBuffer(raw, bufferMinutes);
}

/** Pick the lowest-numbered bay free for [start, end + buffer], including buffer after existing jobs. */
export async function assignBayForInterval(
  supabase: SupabaseClient,
  shopId: string,
  start: Date,
  durationMinutes: number,
  options?: {
    preferredBayId?: string | null;
    requirePreferred?: boolean;
    exclude?: { appointment_id?: string; walkin_id?: string };
  }
): Promise<string | null> {
  const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shopId);
  const bays = await ensureShopBaysSynced(supabase, shopId, washingBays);
  if (bays.length === 0) return null;

  const end = holdEndForJob(start, durationMinutes, bufferMinutes);
  const blocks = await occupancyForScheduling(
    supabase,
    shopId,
    start,
    end,
    bufferMinutes,
    options?.exclude
  );

  return pickFreeBayId(
    bays,
    blocks,
    start,
    end,
    washingBays,
    options?.preferredBayId,
    options?.requirePreferred
  );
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
  const raw = await collectBayOccupancy(supabase, shopId, windowStart, windowEnd);
  const blocks = applySchedulingBuffer(raw, bufferMinutes);

  const items: BayStatusItem[] = bayRows.map((bay) => {
    const label = bay.label?.trim() || `Bay ${bay.bay_number}`;
    const activeBlock = blocks.find(
      (b) =>
        b.bay_id === bay.bay_id &&
        intervalsOverlap(b.start, b.end, atTime, new Date(atTime.getTime() + 60000))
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

/** Free bays for a proposed walk-in / booking window (for owner/customer picker). */
export async function getAvailableBaysForWindow(
  supabase: SupabaseClient,
  shopId: string,
  start: Date,
  durationMinutes: number
): Promise<BayOption[]> {
  const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shopId);
  const bayRows = await ensureShopBaysSynced(supabase, shopId, washingBays);
  const end = holdEndForJob(start, durationMinutes, bufferMinutes);
  const blocks = await occupancyForScheduling(supabase, shopId, start, end, bufferMinutes);
  return listBayAvailability(bayRows, blocks, start, end, washingBays);
}
