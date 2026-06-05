import supabase from '../config/supabase';

export const GALLERY_TABLE_SETUP_HINT =
  'Ask your admin to run packages/backend/sql/shop_gallery_photos_migration.sql in the Supabase SQL editor, then restart the API.';

export function isShopGalleryTableMissing(error: unknown): boolean {
  const e = error as { code?: string; message?: string };
  const msg = (e?.message ?? '').toLowerCase();
  return (
    e?.code === '42P01' ||
    e?.code === 'PGRST205' ||
    msg.includes('shop_gallery_photos') ||
    msg.includes('schema cache')
  );
}

export type ShopGalleryPhoto = {
  photo_id: string;
  shop_id: string;
  photo_url: string;
  created_at: string;
};

export async function fetchGalleryByShopIds(
  shopIds: string[]
): Promise<Map<string, ShopGalleryPhoto[]>> {
  const map = new Map<string, ShopGalleryPhoto[]>();
  if (shopIds.length === 0) return map;

  const { data, error } = await supabase
    .from('shop_gallery_photos')
    .select('photo_id, shop_id, photo_url, created_at')
    .in('shop_id', shopIds)
    .order('created_at', { ascending: false });

  if (error) {
    if (isShopGalleryTableMissing(error)) {
      return map;
    }
    throw error;
  }

  for (const row of data || []) {
    const list = map.get(row.shop_id) || [];
    list.push(row as ShopGalleryPhoto);
    map.set(row.shop_id, list);
  }
  return map;
}

export function shopWithGallery<T extends { shop_id: string; shop_photo_url?: string | null }>(
  shop: T,
  gallery: ShopGalleryPhoto[]
): T & { photo_urls: string[] } {
  const seen = new Set<string>();
  const photo_urls: string[] = [];

  const addUrl = (url: string | null | undefined) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    photo_urls.push(url);
  };

  addUrl(shop.shop_photo_url);
  for (const row of gallery) {
    addUrl(row.photo_url);
  }

  return { ...shop, photo_urls };
}

export async function enrichShopsWithGallery<
  T extends { shop_id: string; shop_photo_url?: string | null },
>(shops: T[]): Promise<Array<T & { photo_urls: string[] }>> {
  const ids = shops.map((s) => s.shop_id);
  const byShop = await fetchGalleryByShopIds(ids);
  return shops.map((s) => shopWithGallery(s, byShop.get(s.shop_id) || []));
}

/** Pending registrations have no gallery table — cover photo only. */
export function pendingShopPhotoUrls(shopPhotoUrl: string | null | undefined): string[] {
  return shopPhotoUrl ? [shopPhotoUrl] : [];
}
