export const REJECTION_FIELD_LABELS: Record<string, string> = {
  shop_name: 'Shop name',
  shop_address: 'Shop address',
  latitude_longitude: 'Shop location coordinates',
  business_permit_url: 'Business permit photo',
  personal_id_front_url: 'Personal ID front photo',
  personal_id_back_url: 'Personal ID back photo',
  shop_photo_url: 'Shop photo',
  contact_number: 'Contact number',
  other: 'Other issue',
};

export type ParsedReviewNotes = {
  fields: string[];
  message: string | null;
  required_fixes: string[];
  raw_text: string | null;
};

export function parseReviewNotes(raw: unknown): ParsedReviewNotes {
  const empty: ParsedReviewNotes = {
    fields: [],
    message: null,
    required_fixes: [],
    raw_text: null,
  };

  if (raw == null) return empty;

  let parsed: Record<string, unknown> | null = null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    parsed = raw as Record<string, unknown>;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return empty;
    try {
      const decoded = JSON.parse(trimmed);
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
        parsed = decoded as Record<string, unknown>;
      } else {
        return { ...empty, raw_text: trimmed };
      }
    } catch {
      return { ...empty, raw_text: trimmed };
    }
  } else {
    return { ...empty, raw_text: String(raw) };
  }

  const fields = Array.isArray(parsed.fields)
    ? parsed.fields.map((v) => String(v).trim()).filter(Boolean)
    : [];
  const requiredFixes = Array.isArray(parsed.required_fixes)
    ? parsed.required_fixes.map((v) => String(v).trim()).filter(Boolean)
    : [];
  const message =
    typeof parsed.message === 'string' && parsed.message.trim()
      ? parsed.message.trim()
      : null;

  return {
    fields,
    message,
    required_fixes: requiredFixes,
    raw_text: null,
  };
}

export function registrationDecisionStatus(data: {
  latest_shop_registration?: { status?: string | null } | null;
  owner_registration_status?: string | null;
}): string {
  const latest = (data.latest_shop_registration?.status || '').toLowerCase();
  if (latest) return latest;
  return (data.owner_registration_status || '').toLowerCase();
}
