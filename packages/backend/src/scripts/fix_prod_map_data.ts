/**
 * One-off production data repair for the public map.
 * - Backfill queue_capacity when 0/null
 * - Insert missing Sunday (day 0) hours
 * - Sanitize add-on layer addresses that stored "????"
 *
 * Does not delete shops or owner accounts.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import { getShopQueueCapacity } from '../utils/shop-hours';
import { sanitizePublicAddress } from '../utils/map-public';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_KEY || ''
);

type HourRow = {
  shop_id: string;
  day_of_week: number;
  opening_time: string | null;
  closing_time: string | null;
  is_closed: boolean | null;
};

function timePart(value: string | null | undefined, fallback: string): string {
  const raw = String(value || '').trim();
  if (!raw) return fallback;
  return raw.length >= 8 ? raw.slice(0, 8) : `${raw}:00`.slice(0, 8);
}

async function main() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    throw new Error('SUPABASE_URL / SUPABASE_SERVICE_KEY missing');
  }

  const { data: shops, error: shopErr } = await supabase
    .from('shop_profiles')
    .select('shop_id, shop_name, shop_address, queue_capacity, washing_bays, latitude, longitude');
  if (shopErr) throw shopErr;

  const { data: hours, error: hoursErr } = await supabase
    .from('operating_hours')
    .select('shop_id, day_of_week, opening_time, closing_time, is_closed');
  if (hoursErr) throw hoursErr;

  const hoursByShop = new Map<string, HourRow[]>();
  for (const row of (hours || []) as HourRow[]) {
    const list = hoursByShop.get(row.shop_id) || [];
    list.push(row);
    hoursByShop.set(row.shop_id, list);
  }

  let capacityUpdated = 0;
  let sundayInserted = 0;

  for (const shop of shops || []) {
    const stored = Number(shop.queue_capacity);
    const nextCapacity = getShopQueueCapacity({
      queue_capacity: shop.queue_capacity,
      washing_bays: shop.washing_bays,
    });
    if (!Number.isFinite(stored) || stored <= 0) {
      const { error } = await supabase
        .from('shop_profiles')
        .update({ queue_capacity: nextCapacity })
        .eq('shop_id', shop.shop_id);
      if (error) throw error;
      capacityUpdated += 1;
      console.log('capacity', shop.shop_name, 0, '->', nextCapacity);
    }

    const shopHours = hoursByShop.get(shop.shop_id) || [];
    const haveDays = new Set(shopHours.map((h) => Number(h.day_of_week)));
    const template =
      shopHours.find((h) => Number(h.day_of_week) === 6) ||
      shopHours.find((h) => Number(h.day_of_week) === 0) ||
      shopHours.find((h) => !h.is_closed) ||
      shopHours[0];
    const opening = timePart(template?.opening_time, '08:00:00');
    const closing = timePart(template?.closing_time, '17:00:00');
    const isClosed = Boolean(template?.is_closed);
    for (let day = 0; day <= 6; day += 1) {
      if (haveDays.has(day)) continue;
      const { error } = await supabase.from('operating_hours').insert({
        shop_id: shop.shop_id,
        day_of_week: day,
        opening_time: opening,
        closing_time: closing,
        is_closed: isClosed,
      });
      if (error) throw error;
      sundayInserted += 1;
      console.log(
        'hours',
        shop.shop_name,
        'day',
        day,
        isClosed ? 'closed' : `${opening}-${closing}`
      );
    }
  }

  const { data: layers, error: layerErr } = await supabase
    .from('add_on_map_layers')
    .select('layer_id, name, address');
  if (layerErr) throw layerErr;

  let layersUpdated = 0;
  for (const layer of layers || []) {
    const original = layer.address == null ? '' : String(layer.address);
    if (!/\?{2,}|\uFFFD/.test(original)) continue;
    const cleaned = sanitizePublicAddress(original);
    const { error } = await supabase
      .from('add_on_map_layers')
      .update({ address: cleaned })
      .eq('layer_id', layer.layer_id);
    if (error) throw error;
    layersUpdated += 1;
    console.log('layer', layer.name, JSON.stringify(original), '->', JSON.stringify(cleaned));
  }

  console.log(
    JSON.stringify({
      shops: shops?.length || 0,
      capacityUpdated,
      sundayInserted,
      layersUpdated,
    })
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
