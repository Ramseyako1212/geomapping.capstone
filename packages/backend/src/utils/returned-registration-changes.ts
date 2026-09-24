/**
 * When admin returns a shop application, review_notes.fields lists what must change.
 * Resubmission is rejected unless at least one flagged field actually differs.
 */

export const RETURNABLE_FIELD_CODES = [
  'shop_name',
  'shop_address',
  'latitude_longitude',
  'business_permit_url',
  'personal_id_front_url',
  'personal_id_back_url',
  'shop_photo_url',
  'contact_number',
  'other',
] as const;

export type ReturnableFieldCode = (typeof RETURNABLE_FIELD_CODES)[number];

export type ShopRegistrationSnapshot = {
  shop_name?: string | null;
  shop_address?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  contact_number?: string | null;
  business_permit_url?: string | null;
  personal_id_front_url?: string | null;
  personal_id_back_url?: string | null;
  shop_photo_url?: string | null;
  personal_id_type?: string | null;
};

const COORD_EPS = 1e-6;

function normText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normUrl(value: unknown): string {
  return String(value ?? '').trim();
}

function coordsEqual(
  aLat: unknown,
  aLng: unknown,
  bLat: unknown,
  bLng: unknown,
): boolean {
  const latA = Number(aLat);
  const lngA = Number(aLng);
  const latB = Number(bLat);
  const lngB = Number(bLng);
  if (![latA, lngA, latB, lngB].every(Number.isFinite)) return false;
  return Math.abs(latA - latB) < COORD_EPS && Math.abs(lngA - lngB) < COORD_EPS;
}

/** Parse flagged field codes from stored review_notes (JSON or plain text). */
export function parseReturnedFieldCodes(reviewNotes: unknown): string[] {
  if (reviewNotes == null) return [];
  if (typeof reviewNotes === 'object' && !Array.isArray(reviewNotes)) {
    const fields = (reviewNotes as { fields?: unknown }).fields;
    return Array.isArray(fields)
      ? fields.map((v) => String(v).trim()).filter(Boolean)
      : [];
  }
  const raw = String(reviewNotes).trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.fields)) {
      return parsed.fields.map((v: unknown) => String(v).trim()).filter(Boolean);
    }
  } catch {
    // plain text — treat as generic "other"
  }
  return ['other'];
}

function fieldChanged(
  code: string,
  previous: ShopRegistrationSnapshot,
  next: ShopRegistrationSnapshot,
): boolean {
  switch (code) {
    case 'shop_name':
      return normText(previous.shop_name) !== normText(next.shop_name);
    case 'shop_address':
      return normText(previous.shop_address) !== normText(next.shop_address);
    case 'latitude_longitude':
      return !coordsEqual(
        previous.latitude,
        previous.longitude,
        next.latitude,
        next.longitude,
      );
    case 'business_permit_url':
      return normUrl(previous.business_permit_url) !== normUrl(next.business_permit_url);
    case 'personal_id_front_url':
      return normUrl(previous.personal_id_front_url) !== normUrl(next.personal_id_front_url);
    case 'personal_id_back_url':
      return normUrl(previous.personal_id_back_url) !== normUrl(next.personal_id_back_url);
    case 'shop_photo_url':
      return normUrl(previous.shop_photo_url) !== normUrl(next.shop_photo_url);
    case 'contact_number':
      return normText(previous.contact_number).replace(/^\+/, '') !==
        normText(next.contact_number).replace(/^\+/, '');
    case 'other':
      return (
        fieldChanged('shop_name', previous, next) ||
        fieldChanged('shop_address', previous, next) ||
        fieldChanged('latitude_longitude', previous, next) ||
        fieldChanged('business_permit_url', previous, next) ||
        fieldChanged('personal_id_front_url', previous, next) ||
        fieldChanged('personal_id_back_url', previous, next) ||
        fieldChanged('shop_photo_url', previous, next) ||
        fieldChanged('contact_number', previous, next) ||
        normText(previous.personal_id_type) !== normText(next.personal_id_type)
      );
    default:
      return false;
  }
}

/**
 * Returns null when resubmission is allowed, or an error message when blocked.
 * If no return fields are recorded, allow (legacy rows / plain notes already mapped to other).
 */
export function getUnchangedReturnResubmitError(
  reviewNotes: unknown,
  previous: ShopRegistrationSnapshot,
  next: ShopRegistrationSnapshot,
): string | null {
  const fields = parseReturnedFieldCodes(reviewNotes);
  if (fields.length === 0) return null;

  const changed = fields.some((code) => fieldChanged(code, previous, next));
  if (changed) return null;

  const labels = fields
    .map((code) => code.replace(/_/g, ' '))
    .join(', ');

  return (
    `Resubmission blocked: update the returned details first (${labels}). ` +
    'Change the flagged fields, then submit again.'
  );
}
