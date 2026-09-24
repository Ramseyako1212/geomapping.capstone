/** Public map listing helpers: labels, addresses, junk shops, nearby duplicates. */

export function uniqueLabelsCaseInsensitive(names: Iterable<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function sanitizePublicAddress(raw: unknown): string | null {
  if (raw == null) return null;
  const cleaned = String(raw)
    .replace(/\uFFFD/g, '')
    .replace(/\?{2,}/g, ' ')
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[,\s]+$/g, '');
  return cleaned || null;
}

export function isPlaceholderPublicShop(shop: {
  shop_name?: string | null;
}): boolean {
  const name = String(shop.shop_name ?? '').trim();
  if (!name) return true;
  const compact = name.replace(/[\s._-]+/g, '').toLowerCase();
  return /^(g+|asdf+|xxx+|test|testing|dummy|gghhgg|foobar|ieie|mcdo|mcdonalds)$/i.test(
    compact,
  );
}

function normalizeShopName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(carwash|auto|shop|center|centre|cafe)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesAreNearDuplicates(a: string, b: string): boolean {
  const na = normalizeShopName(a);
  const nb = normalizeShopName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  return na.includes(nb) || nb.includes(na);
}

function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function listingCompleteness(shop: {
  shop_name?: string | null;
  shop_address?: string | null;
  service_names?: string[] | null;
  shop_photo_url?: string | null;
}): number {
  return (
    String(shop.shop_name ?? '').trim().length +
    String(shop.shop_address ?? '').trim().length +
    (shop.service_names?.length ?? 0) * 25 +
    (shop.shop_photo_url ? 80 : 0)
  );
}

/**
 * Keep the more complete listing when two similarly named shops sit on top of
 * each other (e.g. "Francis" vs "Francis Carwash").
 */
export function preferCompleteNearbyShops<
  T extends {
    shop_id: string;
    shop_name: string;
    latitude: number;
    longitude: number;
    shop_address?: string | null;
    service_names?: string[] | null;
    shop_photo_url?: string | null;
  },
>(shops: T[], maxMeters = 180): T[] {
  const ranked = [...shops].sort(
    (a, b) => listingCompleteness(b) - listingCompleteness(a),
  );
  const kept: T[] = [];
  for (const shop of ranked) {
    const duplicate = kept.find((existing) => {
      if (!namesAreNearDuplicates(existing.shop_name, shop.shop_name)) {
        return false;
      }
      return haversineMeters(existing, shop) <= maxMeters;
    });
    if (!duplicate) kept.push(shop);
  }
  return kept;
}
