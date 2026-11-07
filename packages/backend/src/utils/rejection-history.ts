import supabase from '../config/supabase';

export interface RejectionHistoryEntry {
  pending_id: string;
  shop_name: string;
  rejection_date: string;
  rejection_reason: string;
  review_notes?: any;
  rejected_by?: {
    user_id: string;
    full_name?: string | null;
    email?: string | null;
  } | null;
}

export interface OwnerRejectionSummary {
  rejection_count: number;
  rejections: RejectionHistoryEntry[];
}

/**
 * Parses and formats review notes into a human-readable rejection reason string.
 */
export function formatRejectionReason(raw: any, fallback = 'Application was rejected by admin'): string {
  if (!raw) return fallback;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        return formatParsedReviewNotes(parsed, fallback);
      }
    } catch {
      return trimmed;
    }
    return trimmed;
  }

  if (typeof raw === 'object') {
    return formatParsedReviewNotes(raw, fallback);
  }

  return fallback;
}

function formatParsedReviewNotes(obj: any, fallback: string): string {
  const parts: string[] = [];
  if (typeof obj.message === 'string' && obj.message.trim()) {
    parts.push(obj.message.trim());
  }
  if (Array.isArray(obj.required_fixes) && obj.required_fixes.length > 0) {
    parts.push(
      obj.required_fixes
        .map((f: unknown) => String(f).trim())
        .filter(Boolean)
        .join('; ')
    );
  } else if (Array.isArray(obj.fields) && obj.fields.length > 0) {
    parts.push(`Flagged items: ${obj.fields.join(', ')}`);
  }

  return parts.length > 0 ? parts.join(' — ') : fallback;
}

/**
 * Retrieves the rejection count and full rejection history for a single owner.
 * Deduplicates entries by pending_id / target_id.
 */
export async function getOwnerRejectionHistory(ownerId: string): Promise<OwnerRejectionSummary> {
  if (!ownerId) {
    return { rejection_count: 0, rejections: [] };
  }

  const batchMap = await getBatchOwnerRejections([ownerId]);
  return batchMap.get(ownerId) || { rejection_count: 0, rejections: [] };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(val: string): boolean {
  return UUID_REGEX.test(val);
}

/**
 * Retrieves rejection summaries in batch for multiple owner IDs.
 * Combines pending_shop_registrations (status=rejected) and system_logs (SHOP_REJECTED).
 */
export async function getBatchOwnerRejections(
  ownerIds: string[]
): Promise<Map<string, OwnerRejectionSummary>> {
  const resultMap = new Map<string, OwnerRejectionSummary>();
  const uniqueOwnerIds = Array.from(new Set(ownerIds.filter(Boolean)));
  if (uniqueOwnerIds.length === 0) {
    return resultMap;
  }

  // Pre-seed 0 for every requested ownerId
  for (const id of uniqueOwnerIds) {
    resultMap.set(id, { rejection_count: 0, rejections: [] });
  }

  const validOwnerUuids = uniqueOwnerIds.filter(isUuid);

  try {
    // 1. Fetch rejected pending registrations for these owners (only valid UUIDs)
    let pendingRows: any[] = [];
    if (validOwnerUuids.length > 0) {
      const { data, error: pendingErr } = await supabase
        .from('pending_shop_registrations')
        .select('pending_id, owner_id, shop_name, status, review_notes, submission_date')
        .in('owner_id', validOwnerUuids)
        .eq('status', 'rejected')
        .order('submission_date', { ascending: false });

      if (pendingErr) {
        console.warn('[rejection-history] Error fetching rejected pending registrations:', pendingErr.message);
      } else if (data) {
        pendingRows = data;
      }
    }

    // 2. Fetch all SHOP_REJECTED system logs
    const { data: logs, error: logsErr } = await supabase
      .from('system_logs')
      .select('log_id, target_id, actor_id, details, created_at')
      .eq('action_type', 'SHOP_REJECTED')
      .order('created_at', { ascending: false });

    if (logsErr) {
      console.warn('[rejection-history] Error fetching SHOP_REJECTED system logs:', logsErr.message);
    }

    // Fetch admin details if any actor_ids exist
    const adminUserIds = Array.from(
      new Set((logs || []).map((l: any) => l.actor_id).filter(Boolean))
    );

    const adminInfoMap = new Map<string, { full_name: string | null; email: string | null }>();
    if (adminUserIds.length > 0) {
      const [adminsRes, usersRes] = await Promise.all([
        supabase.from('admin_profile').select('user_id, full_name').in('user_id', adminUserIds),
        supabase.from('users').select('user_id, email').in('user_id', adminUserIds),
      ]);

      const nameByUid = new Map((adminsRes.data || []).map((a: any) => [a.user_id, a.full_name]));
      const emailByUid = new Map((usersRes.data || []).map((u: any) => [u.user_id, u.email]));

      for (const uid of adminUserIds) {
        adminInfoMap.set(uid, {
          full_name: nameByUid.get(uid) || null,
          email: emailByUid.get(uid) || null,
        });
      }
    }

    // Group by owner_id
    for (const ownerId of uniqueOwnerIds) {
      const dedupMap = new Map<string, RejectionHistoryEntry>();

      // A. Populate from pending_shop_registrations
      for (const r of pendingRows || []) {
        if (r.owner_id === ownerId) {
          const entry: RejectionHistoryEntry = {
            pending_id: r.pending_id,
            shop_name: r.shop_name || 'Carwash Shop',
            rejection_date: r.submission_date || new Date().toISOString(),
            rejection_reason: formatRejectionReason(r.review_notes),
            review_notes: r.review_notes,
            rejected_by: null,
          };
          dedupMap.set(r.pending_id, entry);
        }
      }

      // B. Populate / enhance from system_logs
      for (const l of logs || []) {
        const logOwnerId = l.details?.owner_id;
        const targetId = l.target_id;

        // Match if log explicitly specifies this owner_id OR target_id is already in this owner's dedupMap
        if (logOwnerId === ownerId || (targetId && dedupMap.has(targetId))) {
          const key = targetId || l.log_id;
          const adminInfo = l.actor_id ? adminInfoMap.get(l.actor_id) : null;
          const rejectedBy = l.actor_id
            ? {
                user_id: l.actor_id,
                full_name: adminInfo?.full_name || null,
                email: adminInfo?.email || null,
              }
            : null;

          if (dedupMap.has(key)) {
            const existing = dedupMap.get(key)!;
            // The audit log has the true rejection timestamp and acting admin
            existing.rejection_date = l.created_at || existing.rejection_date;
            if (l.details?.shop_name) existing.shop_name = l.details.shop_name;
            if (l.details?.notes) {
              existing.rejection_reason = formatRejectionReason(l.details.notes);
              existing.review_notes = l.details.notes;
            }
            if (rejectedBy) existing.rejected_by = rejectedBy;
          } else {
            dedupMap.set(key, {
              pending_id: key,
              shop_name: l.details?.shop_name || 'Carwash Shop',
              rejection_date: l.created_at || new Date().toISOString(),
              rejection_reason: formatRejectionReason(l.details?.notes),
              review_notes: l.details?.notes,
              rejected_by: rejectedBy,
            });
          }
        }
      }

      const list = Array.from(dedupMap.values()).sort(
        (a, b) => new Date(b.rejection_date).getTime() - new Date(a.rejection_date).getTime()
      );

      resultMap.set(ownerId, {
        rejection_count: list.length,
        rejections: list,
      });
    }
  } catch (err: any) {
    console.error('[rejection-history] Error in getBatchOwnerRejections:', err);
  }

  return resultMap;
}
