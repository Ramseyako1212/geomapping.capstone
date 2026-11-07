import supabase from '../config/supabase';

export type InfraGalleryPhoto = {
  photo_id: string;
  layer_id: string;
  photo_url: string;
  sort_order: number;
  created_at: string;
};

/** Replace all gallery rows for a layer; keeps cover photo_url on parent row. */
export async function syncInfrastructureGallery(
  layerId: string,
  photoUrls: string[]
): Promise<void> {
  const urls = photoUrls.filter(Boolean);

  const { error: delErr } = await supabase
    .from('infrastructure_gallery_photos')
    .delete()
    .eq('layer_id', layerId);

  if (delErr) throw delErr;

  if (urls.length > 0) {
    const rows = urls.map((photo_url, index) => ({
      layer_id: layerId,
      photo_url,
      sort_order: index,
    }));
    const { error: insErr } = await supabase.from('infrastructure_gallery_photos').insert(rows);
    if (insErr) throw insErr;
  }

  const { error: coverErr } = await supabase
    .from('add_on_map_layers')
    .update({ photo_url: urls[0] ?? null })
    .eq('layer_id', layerId);

  if (coverErr) throw coverErr;
}

export async function fetchGalleryByLayerIds(
  layerIds: string[]
): Promise<Map<string, InfraGalleryPhoto[]>> {
  const map = new Map<string, InfraGalleryPhoto[]>();
  if (layerIds.length === 0) return map;

  const { data, error } = await supabase
    .from('infrastructure_gallery_photos')
    .select('photo_id, layer_id, photo_url, sort_order, created_at')
    .in('layer_id', layerIds)
    .order('sort_order', { ascending: true });

  if (error) {
    // Table not migrated yet — fall back to cover photo_url only
    if (error.code === '42P01' || error.message?.includes('infrastructure_gallery_photos')) {
      return map;
    }
    throw error;
  }

  for (const row of data || []) {
    const list = map.get(row.layer_id) || [];
    list.push(row as InfraGalleryPhoto);
    map.set(row.layer_id, list);
  }
  return map;
}

/**
 * Probe whether add_on_map_layers table has operating_hours column.
 * Cached once to avoid repeated failing queries.
 */
let hasOperatingHoursCol: boolean | null = null;

export async function hasOperatingHoursColumn(): Promise<boolean> {
  if (hasOperatingHoursCol !== null) return hasOperatingHoursCol;
  try {
    const { error } = await supabase.from('add_on_map_layers').select('operating_hours').limit(1);
    hasOperatingHoursCol = !error;
  } catch {
    hasOperatingHoursCol = false;
  }
  return hasOperatingHoursCol;
}

/** Extract operating hours from row.operating_hours or embedded in row.notes */
export function extractOperatingHours(row: { operating_hours?: string | null; notes?: string | null }): string | null {
  if (row.operating_hours && typeof row.operating_hours === 'string' && row.operating_hours.trim()) {
    return row.operating_hours.trim();
  }
  if (!row.notes || typeof row.notes !== 'string') return null;
  const match = row.notes.match(/(?:Operating Hours|Hours|Schedule):\s*([^\n\r]+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return null;
}

/** Cleans operating hours text out of notes when displaying notes separately */
export function cleanNotesWithoutHours(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const cleaned = notes.replace(/(?:Operating Hours|Hours|Schedule):\s*[^\n\r]+/gi, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Combines notes and operating hours to ensure persistence even before column migration */
export function composeNotesWithHours(notes: string | null | undefined, operatingHours: string | null | undefined): string | null {
  const clean = cleanNotesWithoutHours(notes);
  const hours = operatingHours?.trim();
  if (hours && clean) {
    return `Operating Hours: ${hours}\n${clean}`;
  } else if (hours) {
    return `Operating Hours: ${hours}`;
  }
  return clean || null;
}

export function layerWithGallery<T extends { layer_id: string; photo_url?: string | null; notes?: string | null; operating_hours?: string | null }>(
  layer: T,
  gallery: InfraGalleryPhoto[]
): T & { photos: InfraGalleryPhoto[]; photo_urls: string[]; operating_hours: string | null; notes: string | null } {
  const photo_urls =
    gallery.length > 0
      ? gallery.map((p) => p.photo_url)
      : layer.photo_url
        ? [layer.photo_url]
        : [];
  const hours = extractOperatingHours(layer);
  const cleanedNotes = cleanNotesWithoutHours(layer.notes);
  return {
    ...layer,
    operating_hours: hours,
    notes: cleanedNotes,
    photos: gallery,
    photo_urls,
    photo_url: photo_urls[0] ?? layer.photo_url ?? null,
  };
}

export async function enrichLayersWithGallery<T extends { layer_id: string; photo_url?: string | null; notes?: string | null; operating_hours?: string | null }>(
  layers: T[]
): Promise<Array<T & { photos: InfraGalleryPhoto[]; photo_urls: string[]; operating_hours: string | null; notes: string | null }>> {
  const ids = layers.map((l) => l.layer_id);
  const byLayer = await fetchGalleryByLayerIds(ids);
  return layers.map((l) => layerWithGallery(l, byLayer.get(l.layer_id) || []));
}
