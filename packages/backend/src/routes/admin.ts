import express, { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { MAX_PHOTO_UPLOAD_BYTES } from '../config/env';
import { SystemSettingsService } from '../services/system-settings';
import { AuditService } from '../services/audit';
import { hashPassword, verifyPassword, validatePassword } from '../utils/auth';
import {
  InfrastructureNodeSchema,
  InfrastructureNodeUpdateSchema,
  InfrastructurePhotoUploadSchema,
} from '../validators/schemas';
import {
  enrichLayersWithGallery,
  syncInfrastructureGallery,
  composeNotesWithHours,
  cleanNotesWithoutHours,
  extractOperatingHours,
  hasOperatingHoursColumn,
} from '../utils/infrastructure-gallery';
import { enrichShopsWithGallery, pendingShopPhotoUrls } from '../utils/shop-gallery';
import { filterShopProfilesToActiveOwners, getActiveOwnerProfileIds } from '../utils/shop-visibility';
import {
  isOwnerShopLocationAllowed,
  OWNER_SHOP_GEOFENCE_ERROR,
} from '../utils/shop-geofence';
import { createNotification } from './notifications';
import { purgeOwnerBusinessData } from '../utils/admin-user-purge';
import {
  getOwnerRejectionHistory,
  getBatchOwnerRejections,
  formatRejectionReason,
} from '../utils/rejection-history';
import { enrichAppointmentWithMultiServices } from './bookings';
import { parseServiceCatalog } from '../utils/service-catalog';

const router = Router();
const infrastructureUploadParser = express.json({ limit: '28mb' });

const ALLOWED_REJECTION_FIELDS = new Set([
  'shop_name',
  'shop_address',
  'latitude_longitude',
  'business_permit_url',
  'personal_id_front_url',
  'personal_id_back_url',
  'shop_photo_url',
  'contact_number',
  'other',
]);

function normalizeReviewNotesPayload(review_notes: any, fallback = 'Rejected by admin'): string {
  if (typeof review_notes === 'string') {
    return review_notes.trim() || fallback;
  }

  if (review_notes && typeof review_notes === 'object') {
    const fields = Array.isArray(review_notes.fields)
      ? review_notes.fields
          .map((v: any) => String(v).trim())
          .filter((v: string) => ALLOWED_REJECTION_FIELDS.has(v))
      : [];
    const message = typeof review_notes.message === 'string' ? review_notes.message.trim() : '';
    const requiredFixes = Array.isArray(review_notes.required_fixes)
      ? review_notes.required_fixes
          .map((v: any) => String(v).trim())
          .filter((v: string) => v.length > 0)
      : [];

    const normalized = {
      fields,
      message: message || null,
      required_fixes: requiredFixes,
    };

    return JSON.stringify(normalized);
  }

  return fallback;
}

function summarizeReviewNotes(normalized: string): string {
  try {
    const parsed = JSON.parse(normalized);
    if (parsed && typeof parsed === 'object') {
      const parts: string[] = [];
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        parts.push(parsed.message.trim());
      }
      if (Array.isArray(parsed.required_fixes) && parsed.required_fixes.length > 0) {
        parts.push(
          parsed.required_fixes
            .map((v: unknown) => String(v).trim())
            .filter(Boolean)
            .join('; ')
        );
      } else if (Array.isArray(parsed.fields) && parsed.fields.length > 0) {
        parts.push(`Please update: ${parsed.fields.join(', ')}`);
      }
      if (parts.length > 0) return parts.join(' ');
    }
  } catch {
    // Stored as plain text.
  }
  const text = String(normalized || '').trim();
  return text || 'Please update your shop details and resubmit.';
}

async function notifyOwnerOfRegistrationDecision(
  ownerId: string,
  title: string,
  body: string
): Promise<void> {
  const { data: ownerRow, error } = await supabase
    .from('owner_profile')
    .select('user_id')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) {
    console.error('[notifyOwnerOfRegistrationDecision] owner lookup failed:', error.message);
    return;
  }
  if (!ownerRow?.user_id) return;

  await createNotification(ownerRow.user_id, title, body, 'system', 'owner');
}

/** PostgREST when a table was never created in Supabase. */
function isMissingTableError(error: unknown, table: string): boolean {
  const msg = String((error as any)?.message ?? '').toLowerCase();
  return msg.includes(table.toLowerCase()) && msg.includes('schema cache');
}

const INFRA_PHOTO_BUCKET = 'documents';
const INFRA_PHOTO_PREFIX = 'infrastructure';

function parseBase64Image(imageData: string): Buffer {
  const raw = imageData.includes(',') ? imageData.split(',')[1]! : imageData;
  return Buffer.from(raw, 'base64');
}

function extensionForMime(mime: string): string {
  const normalized = mime.toLowerCase();
  if (normalized.includes('png')) return 'png';
  if (normalized.includes('webp')) return 'webp';
  if (normalized.includes('gif')) return 'gif';
  return 'jpg';
}

const getAdminId = async (adminUserId?: string): Promise<string> => {
  try {
    if (adminUserId) {
      console.log(`[Admin] Looking up profile for user_id: ${adminUserId}`);
      const { data, error } = await supabase
        .from('admin_profile')
        .select('admin_id')
        .eq('user_id', adminUserId)
        .maybeSingle();

      if (error) {
        console.error('[Admin] Database error during profile lookup:', error);
        throw error;
      }
      if (!data) {
        console.warn(`[Admin] No admin profile found for user ${adminUserId}. Attempting to create one...`);
        // Check if this user is actually an admin
        const { data: user } = await supabase.from('users').select('role').eq('user_id', adminUserId).single();
        if (user?.role === 'admin') {
          const { data: newProfile, error: createError } = await supabase
            .from('admin_profile')
            .insert([{ user_id: adminUserId, full_name: 'Admin' }])
            .select('admin_id')
            .single();
          if (createError) throw createError;
          return newProfile.admin_id;
        }
        throw new Error(`Admin profile not found for user ${adminUserId} and user is not an admin`);
      }
      return data.admin_id;
    }

    // Default fallback: get the first available admin
    console.log('[Admin] No adminUserId provided, searching for any available admin...');
    let { data, error } = await supabase
      .from('admin_profile')
      .select('admin_id')
      .order('date_assigned', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('[Admin] Error fetching fallback admin profile:', error);
      throw error;
    }

    if (!data) {
      console.warn('[Admin] No admin_profile exists. Attempting auto-heal...');
      // Auto-heal missing admin_profile by creating one from the first admin user.
      const { data: adminUser, error: adminUserError } = await supabase
        .from('users')
        .select('user_id, email')
        .eq('role', 'admin')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (adminUserError) {
        console.error('[Admin] Error fetching fallback admin user:', adminUserError);
        throw adminUserError;
      }

      if (!adminUser) {
        console.error('[Admin] CRITICAL: No admin user found in database.');
        throw new Error('No admin user found. Please create a user with role="admin" in the database.');
      }

      const fallbackName = adminUser.email ? String(adminUser.email).split('@')[0] : 'System Admin';
      const { data: createdProfile, error: createProfileError } = await supabase
        .from('admin_profile')
        .insert([
          {
            user_id: adminUser.user_id,
            full_name: fallbackName,
            contact_number: null,
          },
        ])
        .select('admin_id')
        .single();

      if (createProfileError) {
        console.error('[Admin] Failed to create auto-heal admin profile:', createProfileError);
        throw createProfileError;
      }

      console.log(`[Admin] Auto-healed: Created admin profile for user ${adminUser.user_id}`);
      data = createdProfile;
    }
    return data.admin_id;
  } catch (err: any) {
    console.error('❌ [getAdminId] Failed:', err.message);
    throw err;
  }
};

/**
 * GET /api/admin/approvals
 * Load pending/under_review shop registrations for approvals page
 */
router.get('/approvals', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const requestedStatus = String(req.query.status || 'pending').trim().toLowerCase();
    const statuses =
      requestedStatus === 'all'
        ? ['pending', 'under_review', 'approved', 'rejected']
        : requestedStatus === 'open'
          ? ['pending', 'under_review']
          : [requestedStatus];

    const { data: pendingRows, error: pendingError } = await supabase
      .from('pending_shop_registrations')
      .select('*')
      .in('status', statuses)
      .order('submission_date', { ascending: false });

    if (pendingError) {
      throw pendingError;
    }

    const ownerIds = Array.from(new Set((pendingRows || []).map((row: any) => row.owner_id)));

    const { data: ownerRows, error: ownerRowsError } = await supabase
      .from('owner_profile')
      .select('owner_id, user_id, full_name, contact_number')
      .in('owner_id', ownerIds.length > 0 ? ownerIds : ['00000000-0000-0000-0000-000000000000']);

    if (ownerRowsError) {
      throw ownerRowsError;
    }

    const userIds = Array.from(new Set((ownerRows || []).map((row: any) => row.user_id)));
    const { data: userRows, error: userRowsError } = await supabase
      .from('users')
      .select('user_id, email')
      .in('user_id', userIds.length > 0 ? userIds : ['00000000-0000-0000-0000-000000000000']);

    if (userRowsError) {
      throw userRowsError;
    }

    const ownersById = new Map((ownerRows || []).map((row: any) => [row.owner_id, row]));
    const usersById = new Map((userRows || []).map((row: any) => [row.user_id, row]));

    // Check approved_business_records and shop_profiles / shop_photos for live photos
    const pendingIds = (pendingRows || []).map((r: any) => r.pending_id);
    const { data: appRecords } = pendingIds.length > 0
      ? await supabase.from('approved_business_records').select('pending_id, business_id').in('pending_id', pendingIds)
      : { data: [] };
    const businessIdByPending = new Map((appRecords || []).map((a: any) => [a.pending_id, a.business_id]));
    const bIds = Array.from(new Set(Array.from(businessIdByPending.values()).filter(Boolean)));

    const { data: sProfiles } = bIds.length > 0
      ? await supabase.from('shop_profiles').select('shop_id, business_id, shop_photo_url').in('business_id', bIds)
      : { data: [] };
    const profileByBiz = new Map((sProfiles || []).map((p: any) => [p.business_id, p]));
    const sIds = (sProfiles || []).map((p: any) => p.shop_id).filter(Boolean);

    const { data: sPhotos } = sIds.length > 0
      ? await supabase.from('shop_photos').select('shop_id, photo_url').in('shop_id', sIds).order('is_primary', { ascending: false })
      : { data: [] };
    const photoBySId = new Map<string, string>();
    for (const ph of (sPhotos || [])) {
      if (!photoBySId.has(ph.shop_id) && ph.photo_url) photoBySId.set(ph.shop_id, ph.photo_url);
    }

    const rejectionsByOwner = await getBatchOwnerRejections(ownerIds);

    const approvals = (pendingRows || []).map((pending: any) => {
      const owner = ownersById.get(pending.owner_id);
      const ownerUser = owner ? usersById.get(owner.user_id) : null;
      const bizId = businessIdByPending.get(pending.pending_id);
      const prof = bizId ? profileByBiz.get(bizId) : null;
      const livePhoto = prof?.shop_photo_url || (prof?.shop_id ? photoBySId.get(prof.shop_id) : null);
      const effectivePhoto = pending.shop_photo_url || livePhoto || null;
      const rejSummary = rejectionsByOwner.get(pending.owner_id) || { rejection_count: 0, rejections: [] };

      return {
        pending_id: pending.pending_id,
        status: pending.status,
        review_notes: pending.review_notes,
        submitted_at: pending.submission_date,
        rejection_count: rejSummary.rejection_count,
        rejections: rejSummary.rejections,
        owner: {
          owner_id: owner?.owner_id || null,
          user_id: owner?.user_id || null,
          full_name: owner?.full_name || 'Unknown Owner',
          contact_number: owner?.contact_number || null,
          email: ownerUser?.email || null,
          rejection_count: rejSummary.rejection_count,
          rejections: rejSummary.rejections,
        },
        shop: {
          shop_name: pending.shop_name,
          shop_address: pending.shop_address,
          contact_number: pending.contact_number,
          latitude: pending.latitude,
          longitude: pending.longitude,
          business_permit_url: pending.business_permit_url,
          personal_id_type: pending.personal_id_type,
          personal_id_front_url: pending.personal_id_front_url,
          personal_id_back_url: pending.personal_id_back_url,
          shop_photo_url: effectivePhoto,
        },
      };
    });

    const pendingCount = approvals.filter((item: any) => item.status === 'pending' || item.status === 'under_review').length;
    const approvedTodayCount = approvals.filter(
      (item: any) =>
        item.status === 'approved' &&
        new Date(item.submitted_at).toDateString() === new Date().toDateString()
    ).length;
    const { count: systemLogRejectionCount } = await supabase
      .from('system_logs')
      .select('*', { count: 'exact', head: true })
      .eq('action_type', 'SHOP_REJECTED');

    const rejectedCount = Math.max(
      approvals.filter((item: any) => item.status === 'rejected').length,
      systemLogRejectionCount ?? 0
    );
    const approvedTotalCount = approvals.filter((item: any) => item.status === 'approved').length;

    const { count: liveShopsCount, error: liveShopsError } = await supabase
      .from('shop_profiles')
      .select('*', { count: 'exact', head: true });

    if (liveShopsError) {
      throw liveShopsError;
    }

    res.json({
      success: true,
      stats: {
        total_pending: pendingCount,
        approved_today: approvedTodayCount,
        rejected_total: rejectedCount,
        approved_total: approvedTotalCount,
        live_shops: liveShopsCount ?? 0,
      },
      approvals,
    });
  } catch (error: any) {
    console.error('===== ADMIN APPROVALS CRASH =====');
    console.error('Error name:', error.name);
    console.error('Error message:', error.message);
    console.error('Error details:', error.details || 'No details');
    console.error('Error code:', error.code || 'No code');
    console.error('Full stack:', error.stack);
    console.error('=================================');
    res.status(500).json({ error: error.message || 'Failed to fetch approvals', details: error.details });
  }
});

/**
 * GET /api/admin/approvals/history
 * Returns the history of approval decisions (approved + rejected) with:
 *  - Decision date (approval_date for approved, system_logs.created_at for rejected)
 *  - Decided-by admin name + email
 *  - Owner name + email + contact
 *  - Shop info including supporting documents
 *
 * Query params:
 *   status      'approved' | 'rejected' | 'all'  (default 'all')
 *   q           substring search on shop_name / owner full_name (case-insensitive)
 *   date_from   ISO date (filters on submission_date)
 *   date_to     ISO date (filters on submission_date)
 *   limit, offset  pagination (defaults 50/0)
 */
router.get('/approvals/history', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');

    const statusFilter = String(req.query.status || 'all').toLowerCase();
    const allowedStatuses = ['approved', 'rejected'];
    const statuses = statusFilter === 'all'
      ? allowedStatuses
      : allowedStatuses.includes(statusFilter) ? [statusFilter] : allowedStatuses;

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const dateFrom = typeof req.query.date_from === 'string' ? req.query.date_from : undefined;
    const dateTo = typeof req.query.date_to === 'string' ? req.query.date_to : undefined;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    let query = supabase
      .from('pending_shop_registrations')
      .select('*', { count: 'exact' })
      .in('status', statuses);

    if (dateFrom) query = query.gte('submission_date', dateFrom);
    if (dateTo) query = query.lte('submission_date', dateTo);
    // Note: `q` is filtered after joining owner_profile so searching by either shop_name or owner_name works.

    const { data: rows, count, error } = await query
      .order('submission_date', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;

    const list = rows || [];
    const pendingIds = list.map(r => r.pending_id);
    const ownerIds = Array.from(new Set(list.map(r => r.owner_id)));

    // Pull approval records for the approved ones
    const approvedIds = list.filter(r => r.status === 'approved').map(r => r.pending_id);
    const rejectedIds = list.filter(r => r.status === 'rejected').map(r => r.pending_id);

    const [approvalsRes, rejectionLogsRes, ownersRes] = await Promise.all([
      approvedIds.length > 0
        ? supabase
            .from('approved_business_records')
            .select('pending_id, business_id, approval_date, admin_id')
            .in('pending_id', approvedIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
      rejectedIds.length > 0
        ? supabase
            .from('system_logs')
            .select('actor_id, created_at, target_id, details')
            .eq('action_type', 'SHOP_REJECTED')
            .in('target_id', rejectedIds)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] as any[], error: null as any }),
      ownerIds.length > 0
        ? supabase
            .from('owner_profile')
            .select('owner_id, user_id, full_name, contact_number')
            .in('owner_id', ownerIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
    ]);

    if (approvalsRes.error) throw approvalsRes.error;
    if (rejectionLogsRes.error) throw rejectionLogsRes.error;
    if (ownersRes.error) throw ownersRes.error;

    const owners = ownersRes.data || [];
    const ownerById = new Map(owners.map(o => [o.owner_id, o]));
    const ownerUserIds = Array.from(new Set(owners.map(o => o.user_id).filter(Boolean)));

    const approvalRows = approvalsRes.data || [];
    const adminIds = Array.from(new Set(approvalRows.map(a => a.admin_id).filter(Boolean)));
    const rejectionRows = rejectionLogsRes.data || [];
    const rejectAdminUserIds = Array.from(new Set(rejectionRows.map(r => r.actor_id).filter(Boolean)));

    const [adminsRes, adminUsersRes, ownerUsersRes] = await Promise.all([
      adminIds.length > 0
        ? supabase
            .from('admin_profile')
            .select('admin_id, user_id, full_name')
            .in('admin_id', adminIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
      rejectAdminUserIds.length > 0
        ? supabase
            .from('admin_profile')
            .select('admin_id, user_id, full_name')
            .in('user_id', rejectAdminUserIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
      ownerUserIds.length > 0
        ? supabase
            .from('users')
            .select('user_id, email')
            .in('user_id', ownerUserIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
    ]);

    if (adminsRes.error) throw adminsRes.error;
    if (adminUsersRes.error) throw adminUsersRes.error;
    if (ownerUsersRes.error) throw ownerUsersRes.error;

    const adminByAdminId = new Map((adminsRes.data || []).map(a => [a.admin_id, a]));
    const adminUserIds = Array.from(new Set([
      ...(adminsRes.data || []).map(a => a.user_id),
      ...(adminUsersRes.data || []).map(a => a.user_id),
    ].filter(Boolean)));

    const adminEmailRes = adminUserIds.length > 0
      ? await supabase.from('users').select('user_id, email').in('user_id', adminUserIds)
      : { data: [] as any[], error: null as any };
    if (adminEmailRes.error) throw adminEmailRes.error;
    const emailByUserId = new Map<string, string>();
    for (const u of (adminEmailRes.data || [])) emailByUserId.set(u.user_id, u.email);
    for (const u of (ownerUsersRes.data || [])) emailByUserId.set(u.user_id, u.email);

    const adminByUserId = new Map((adminUsersRes.data || []).map(a => [a.user_id, a]));
    const approvalByPending = new Map(approvalRows.map(a => [a.pending_id, a]));
    // Use the most recent rejection log per pending_id
    const rejectionByPending = new Map<string, any>();
    for (const r of rejectionRows) {
      if (!rejectionByPending.has(r.target_id)) rejectionByPending.set(r.target_id, r);
    }

    const businessIds = Array.from(new Set(approvalRows.map((a: any) => a.business_id).filter(Boolean)));
    const { data: sProfilesHist } = businessIds.length > 0
      ? await supabase.from('shop_profiles').select('shop_id, business_id, shop_photo_url').in('business_id', businessIds)
      : { data: [] as any[] };
    const profileByBizHist = new Map((sProfilesHist || []).map((p: any) => [p.business_id, p]));
    const sIdsHist = (sProfilesHist || []).map((p: any) => p.shop_id).filter(Boolean);

    const { data: sPhotosHist } = sIdsHist.length > 0
      ? await supabase.from('shop_photos').select('shop_id, photo_url').in('shop_id', sIdsHist).order('is_primary', { ascending: false })
      : { data: [] as any[] };
    const photoBySIdHist = new Map<string, string>();
    for (const ph of (sPhotosHist || [])) {
      if (!photoBySIdHist.has(ph.shop_id) && ph.photo_url) photoBySIdHist.set(ph.shop_id, ph.photo_url);
    }

    const rejectionsByOwnerHist = await getBatchOwnerRejections(ownerIds);

    const items = list.map(row => {
      const owner = ownerById.get(row.owner_id);
      const ownerUserId = owner?.user_id ?? null;
      const ownerEmail = ownerUserId ? emailByUserId.get(ownerUserId) ?? null : null;
      const rejSummary = rejectionsByOwnerHist.get(row.owner_id) || { rejection_count: 0, rejections: [] };

      let decidedAt: string | null = null;
      let decidedByName: string | null = null;
      let decidedByEmail: string | null = null;
      let decidedByUserId: string | null = null;

      if (row.status === 'approved') {
        const ap = approvalByPending.get(row.pending_id);
        decidedAt = ap?.approval_date ?? null;
        const admin = ap?.admin_id ? adminByAdminId.get(ap.admin_id) : null;
        if (admin) {
          decidedByName = admin.full_name ?? null;
          decidedByUserId = admin.user_id ?? null;
          if (admin.user_id) decidedByEmail = emailByUserId.get(admin.user_id) ?? null;
        }
      } else if (row.status === 'rejected') {
        const rej = rejectionByPending.get(row.pending_id);
        decidedAt = rej?.created_at ?? null;
        if (rej?.actor_id) {
          decidedByUserId = rej.actor_id;
          const admin = adminByUserId.get(rej.actor_id);
          if (admin) decidedByName = admin.full_name ?? null;
          decidedByEmail = emailByUserId.get(rej.actor_id) ?? null;
        }
      }

      const ap = approvalByPending.get(row.pending_id);
      const prof = ap?.business_id ? profileByBizHist.get(ap.business_id) : null;
      const livePhoto = prof?.shop_photo_url || (prof?.shop_id ? photoBySIdHist.get(prof.shop_id) : null);
      const effectivePhoto = row.shop_photo_url || livePhoto || null;

      return {
        pending_id: row.pending_id,
        status: row.status,
        review_notes: row.review_notes,
        submitted_at: row.submission_date,
        decided_at: decidedAt,
        decided_by: decidedByUserId
          ? { user_id: decidedByUserId, full_name: decidedByName, email: decidedByEmail }
          : null,
        rejection_count: rejSummary.rejection_count,
        rejections: rejSummary.rejections,
        owner: {
          owner_id: owner?.owner_id ?? null,
          user_id: ownerUserId,
          full_name: owner?.full_name || 'Unknown Owner',
          contact_number: owner?.contact_number ?? null,
          email: ownerEmail,
          rejection_count: rejSummary.rejection_count,
          rejections: rejSummary.rejections,
        },
        shop: {
          shop_name: row.shop_name,
          shop_address: row.shop_address,
          contact_number: row.contact_number,
          latitude: row.latitude,
          longitude: row.longitude,
          business_permit_url: row.business_permit_url,
          personal_id_type: row.personal_id_type,
          personal_id_front_url: row.personal_id_front_url,
          personal_id_back_url: row.personal_id_back_url,
          shop_photo_url: effectivePhoto,
        },
      };
    });

    // Optional q filter on owner name (server-side)
    const filtered = q
      ? items.filter(it =>
          (it.shop.shop_name || '').toLowerCase().includes(q.toLowerCase()) ||
          (it.owner.full_name || '').toLowerCase().includes(q.toLowerCase())
        )
      : items;

    // Aggregate counts (over the whole result set scoped by date filter, not paginated)
    const approvedCount = list.filter(r => r.status === 'approved').length;
    const rejectedCount = list.filter(r => r.status === 'rejected').length;

    res.json({
      success: true,
      total: count || 0,
      limit,
      offset,
      stats: {
        page_approved: approvedCount,
        page_rejected: rejectedCount,
      },
      items: filtered,
      _debug: { pending_ids_returned: pendingIds.length },
    });
  } catch (error: any) {
    console.error('Approvals history error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch approval history' });
  }
});

/**
 * POST /api/admin/approvals/:pendingId/approve
 * Approve owner shop registration and promote it to live shop profile.
 */
router.post('/approvals/:pendingId/approve', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { pendingId } = req.params;
    const {
      admin_user_id,
      review_notes,
      shop_description,
      queue_capacity,
      rules_description,
      grants_reward_points,
      accepts_point_redemption,
      points_per_service,
      min_points_for_redemption,
    } = req.body;

    const { data: pendingRegistration, error: pendingError } = await supabase
      .from('pending_shop_registrations')
      .select('*')
      .eq('pending_id', pendingId)
      .maybeSingle();

    if (pendingError) {
      throw pendingError;
    }

    if (!pendingRegistration) {
      return res.status(404).json({ error: 'Pending registration not found' });
    }

    if (
      !isOwnerShopLocationAllowed(
        Number(pendingRegistration.latitude),
        Number(pendingRegistration.longitude),
      )
    ) {
      return res.status(400).json({
        error: OWNER_SHOP_GEOFENCE_ERROR,
        code: 'OUTSIDE_SERVICE_AREA',
      });
    }

    const adminId = await getAdminId(admin_user_id);

    let businessRecord: any = null;
    const { data: existingBusiness, error: existingBusinessError } = await supabase
      .from('approved_business_records')
      .select('*')
      .eq('pending_id', pendingId)
      .maybeSingle();

    if (existingBusinessError && existingBusinessError.code !== 'PGRST116') {
      throw existingBusinessError;
    }

    if (existingBusiness) {
      businessRecord = existingBusiness;
    } else {
      const { data: createdBusiness, error: createBusinessError } = await supabase
        .from('approved_business_records')
        .insert([
          {
            pending_id: pendingRegistration.pending_id,
            owner_id: pendingRegistration.owner_id,
            admin_id: adminId,
          },
        ])
        .select()
        .single();

      if (createBusinessError) {
        throw createBusinessError;
      }
      businessRecord = createdBusiness;
    }

    const { data: existingShopProfile, error: existingShopProfileError } = await supabase
      .from('shop_profiles')
      .select('*')
      .eq('business_id', businessRecord.business_id)
      .maybeSingle();

    if (existingShopProfileError && existingShopProfileError.code !== 'PGRST116') {
      throw existingShopProfileError;
    }

    const profilePayload = {
      shop_name: pendingRegistration.shop_name,
      shop_address: pendingRegistration.shop_address,
      latitude: pendingRegistration.latitude,
      longitude: pendingRegistration.longitude,
      contact_number: pendingRegistration.contact_number,
      shop_description: shop_description || null,
      queue_capacity: queue_capacity ?? null,
      rules_description: rules_description || null,
      grants_reward_points: grants_reward_points ?? true,
      accepts_point_redemption: accepts_point_redemption ?? true,
      points_per_service: points_per_service ?? 10,
      min_points_for_redemption: min_points_for_redemption ?? 100,
      shop_photo_url: pendingRegistration.shop_photo_url || null,
      updated_at: new Date().toISOString(),
    };

    let shopProfile: any = null;
    if (existingShopProfile) {
      const { data, error } = await supabase
        .from('shop_profiles')
        .update(profilePayload)
        .eq('shop_id', existingShopProfile.shop_id)
        .select()
        .single();

      if (error) {
        throw error;
      }
      shopProfile = data;
    } else {
      const { data, error } = await supabase
        .from('shop_profiles')
        .insert([
          {
            business_id: businessRecord.business_id,
            ...profilePayload,
          },
        ])
        .select()
        .single();

      if (error) {
        throw error;
      }
      shopProfile = data;
    }

    await supabase
      .from('pending_shop_registrations')
      .update({
        status: 'approved',
        review_notes: review_notes || null,
      })
      .eq('pending_id', pendingId);

    await supabase
      .from('owner_profile')
      .update({
        registration_status: 'approved',
        government_id_type: pendingRegistration.personal_id_type || null,
      })
      .eq('owner_id', pendingRegistration.owner_id);

    await AuditService.logAdminAction(adminId, 'SHOP_APPROVED', shopProfile.shop_id, {
      shop_name: shopProfile.shop_name,
      owner_id: pendingRegistration.owner_id,
      notes: review_notes
    });

    await notifyOwnerOfRegistrationDecision(
      pendingRegistration.owner_id,
      'Shop registration approved',
      `${shopProfile.shop_name} is now live. Open your owner dashboard to start managing your shop.`
    );

    res.json({
      success: true,
      message: 'Shop approved successfully',
      business_record: businessRecord,
      shop_profile: shopProfile,
    });
  } catch (error: any) {
    console.error('Approve registration error:', error);
    res.status(500).json({ error: error.message || 'Failed to approve registration' });
  }
});

/**
 * POST /api/admin/approvals/:pendingId/reject
 */
router.post('/approvals/:pendingId/reject', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { pendingId } = req.params;
    const { review_notes } = req.body;
    const normalizedReviewNotes = normalizeReviewNotesPayload(review_notes);

    const { data: pendingRegistration, error: pendingError } = await supabase
      .from('pending_shop_registrations')
      .select('pending_id, owner_id, shop_name, status')
      .eq('pending_id', pendingId)
      .maybeSingle();

    if (pendingError) {
      throw pendingError;
    }
    if (!pendingRegistration) {
      return res.status(404).json({ error: 'Pending registration not found' });
    }

    if (!['pending', 'under_review'].includes(String(pendingRegistration.status))) {
      return res.status(400).json({
        error: `Cannot reject a registration with status '${pendingRegistration.status}'`,
      });
    }

    await supabase
      .from('pending_shop_registrations')
      .update({
        status: 'rejected',
        review_notes: normalizedReviewNotes,
      })
      .eq('pending_id', pendingId);

    await supabase
      .from('owner_profile')
      .update({ registration_status: 'rejected' })
      .eq('owner_id', pendingRegistration.owner_id);

    await AuditService.logAdminAction(req.user!.user_id, 'SHOP_REJECTED', String(pendingId), {
      owner_id: pendingRegistration.owner_id,
      notes: normalizedReviewNotes
    });

    const shopLabel = pendingRegistration.shop_name || 'your shop';
    const historySummary = await getOwnerRejectionHistory(pendingRegistration.owner_id);
    const totalRejectionCount = historySummary?.rejection_count ?? 1;
    const MAX_REJECTIONS = 3;
    const isFinal = totalRejectionCount >= MAX_REJECTIONS;
    const noteSummary = summarizeReviewNotes(normalizedReviewNotes);
    const decisionMessage = isFinal
      ? `${shopLabel} was rejected (${totalRejectionCount}/${MAX_REJECTIONS}). Maximum rejection attempts reached (3 times). This registration cannot be resubmitted. ${noteSummary}`
      : `${shopLabel} was rejected (attempt ${totalRejectionCount} of ${MAX_REJECTIONS}). You have ${MAX_REJECTIONS - totalRejectionCount} attempt(s) remaining. You may update your details and resubmit. ${noteSummary}`;
    await notifyOwnerOfRegistrationDecision(
      pendingRegistration.owner_id,
      isFinal ? 'Shop registration rejected (final)' : 'Shop registration needs updates',
      decisionMessage
    );

    res.json({
      success: true,
      message: 'Registration rejected',
      rejection_count: totalRejectionCount,
      max_rejections: MAX_REJECTIONS,
      is_final: isFinal,
      can_resubmit: !isFinal,
    });
  } catch (error: any) {
    console.error('Reject registration error:', error);
    res.status(500).json({ error: error.message || 'Failed to reject registration' });
  }
});

/**
 * POST /api/admin/approvals/:pendingId/return
 * Send the application back to the owner for corrections (not a final reject).
 */
router.post('/approvals/:pendingId/return', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { pendingId } = req.params;
    const { review_notes } = req.body;
    const normalizedReviewNotes = normalizeReviewNotesPayload(review_notes, 'Returned for updates');

    const { data: pendingRegistration, error: pendingError } = await supabase
      .from('pending_shop_registrations')
      .select('pending_id, owner_id, shop_name')
      .eq('pending_id', pendingId)
      .maybeSingle();

    if (pendingError) {
      throw pendingError;
    }
    if (!pendingRegistration) {
      return res.status(404).json({ error: 'Pending registration not found' });
    }

    await supabase
      .from('pending_shop_registrations')
      .update({
        status: 'under_review',
        review_notes: normalizedReviewNotes,
      })
      .eq('pending_id', pendingId);

    await supabase
      .from('owner_profile')
      .update({ registration_status: 'pending' })
      .eq('owner_id', pendingRegistration.owner_id);

    await AuditService.logAdminAction(req.user!.user_id, 'SHOP_RETURNED', String(pendingId), {
      owner_id: pendingRegistration.owner_id,
      shop_name: pendingRegistration.shop_name,
      notes: normalizedReviewNotes,
    });

    const shopLabel = pendingRegistration.shop_name || 'your shop';
    const historySummary = await getOwnerRejectionHistory(pendingRegistration.owner_id);
    const totalRejectionCount = historySummary?.rejection_count ?? 1;
    const MAX_REJECTIONS = 3;
    const isFinal = totalRejectionCount >= MAX_REJECTIONS;
    const noteSummary = summarizeReviewNotes(normalizedReviewNotes);
    const decisionMessage = isFinal
      ? `${shopLabel} was rejected (${totalRejectionCount}/${MAX_REJECTIONS}). Maximum rejection attempts reached (3 times). This registration cannot be resubmitted. ${noteSummary}`
      : `${shopLabel} was rejected (attempt ${totalRejectionCount} of ${MAX_REJECTIONS}). You have ${MAX_REJECTIONS - totalRejectionCount} attempt(s) remaining. You may update your details and resubmit. ${noteSummary}`;
    await notifyOwnerOfRegistrationDecision(
      pendingRegistration.owner_id,
      'Shop registration returned',
      `${shopLabel} was returned for updates. ${summarizeReviewNotes(normalizedReviewNotes)} Fix the flagged items and resubmit.`
    );

    res.json({
      success: true,
      message: 'Registration returned to owner',
    });
  } catch (error: any) {
    console.error('Return registration error:', error);
    res.status(500).json({ error: error.message || 'Failed to return registration' });
  }
});

const isMissingColumnError = (err: { message?: string } | null) =>
  Boolean(err?.message?.includes('does not exist'));

type SupabaseSelectResult = { data: Record<string, unknown>[] | null; error: { message?: string } | null };

/** Run a Supabase select; retry with fewer columns if the DB is missing optional fields. */
async function selectWithColumnFallback(
  run: (columns: string) => PromiseLike<SupabaseSelectResult>,
  fullColumns: string,
  coreColumns: string,
): Promise<SupabaseSelectResult> {
  let result = await run(fullColumns);
  if (isMissingColumnError(result.error)) {
    result = await run(coreColumns);
  }
  return result;
}

/**
 * GET /api/admin/maps/shops
 * Returns pending + approved shops for admin map synchronization view.
 */
router.get('/maps/shops', authMiddleware, roleMiddleware(['admin']), async (_req: Request, res: Response) => {
  try {
    const pendingSelectFull =
      'pending_id, owner_id, shop_name, shop_address, latitude, longitude, status, submission_date, shop_photo_url, contact_number, queue_capacity, review_notes';
    const pendingSelectCore =
      'pending_id, owner_id, shop_name, shop_address, latitude, longitude, status, submission_date, shop_photo_url, contact_number';

    const pendingResult = await selectWithColumnFallback(
      async (columns) =>
        (await supabase
          .from('pending_shop_registrations')
          .select(columns)
          .in('status', ['pending', 'under_review'])) as SupabaseSelectResult,
      pendingSelectFull,
      pendingSelectCore,
    );

    if (pendingResult.error) {
      throw pendingResult.error;
    }

    const approvedSelectFull =
      'shop_id, business_id, shop_name, shop_description, shop_address, latitude, longitude, updated_at, created_at, shop_photo_url, contact_number, queue_capacity, rules_description, grants_reward_points, accepts_point_redemption, min_points_for_redemption, reward_type, reward_value';
    const approvedSelectCore =
      'shop_id, business_id, shop_name, shop_address, latitude, longitude, updated_at, shop_photo_url, contact_number, queue_capacity';

    const approvedResult = await selectWithColumnFallback(
      async (columns) =>
        (await supabase.from('shop_profiles').select(columns)) as SupabaseSelectResult,
      approvedSelectFull,
      approvedSelectCore,
    );

    if (approvedResult.error) {
      throw approvedResult.error;
    }

    const pendingRows = pendingResult.data;
    const approvedRows = approvedResult.data;

    const activeOwnerIds = await getActiveOwnerProfileIds();
    const pendingFiltered = (pendingRows || []).filter((row: { owner_id?: string }) =>
      row.owner_id ? activeOwnerIds.has(row.owner_id) : false,
    );

    const approvedVisible = await filterShopProfilesToActiveOwners(
      (approvedRows || []) as { business_id?: string | null }[],
    );

    const approvedEnriched = await enrichShopsWithGallery(
      approvedVisible as { shop_id: string; shop_photo_url?: string | null }[],
    );

    // Collect all business_ids from approved shops to find their owner_id
    const businessIds = [
      ...new Set(
        (approvedEnriched || [])
          .map((s: any) => s.business_id)
          .filter((id: any): id is string => Boolean(id)),
      ),
    ];

    let bizRecords: any[] = [];
    if (businessIds.length > 0) {
      const { data: bData, error: bErr } = await supabase
        .from('approved_business_records')
        .select('business_id, owner_id')
        .in('business_id', businessIds);
      if (bErr) throw bErr;
      bizRecords = bData || [];
    }

    const bizToOwnerId = new Map(bizRecords.map((b: any) => [b.business_id, b.owner_id]));

    const allOwnerIds = [
      ...new Set([
        ...bizRecords.map((b: any) => b.owner_id),
        ...(pendingFiltered || []).map((p: any) => p.owner_id),
      ].filter((id: any): id is string => Boolean(id))),
    ];

    let ownerProfiles: any[] = [];
    if (allOwnerIds.length > 0) {
      const { data: oData, error: oErr } = await supabase
        .from('owner_profile')
        .select('owner_id, user_id, full_name, contact_number')
        .in('owner_id', allOwnerIds);
      if (oErr) throw oErr;
      ownerProfiles = oData || [];
    }

    const allUserIds = [
      ...new Set(ownerProfiles.map((o: any) => o.user_id).filter((id: any): id is string => Boolean(id))),
    ];

    let userRecords: any[] = [];
    if (allUserIds.length > 0) {
      const { data: uData, error: uErr } = await supabase
        .from('users')
        .select('user_id, email')
        .in('user_id', allUserIds);
      if (uErr) throw uErr;
      userRecords = uData || [];
    }

    const userEmailMap = new Map(userRecords.map((u: any) => [u.user_id, u.email]));
    const ownerInfoMap = new Map(
      ownerProfiles.map((o: any) => [
        o.owner_id,
        {
          owner_id: o.owner_id,
          owner_name: o.full_name,
          owner_email: userEmailMap.get(o.user_id) || null,
          contact_number: o.contact_number,
        },
      ]),
    );

    const approvedWithOwners = (approvedEnriched || []).map((shop: any) => {
      const ownerId = bizToOwnerId.get(shop.business_id) || null;
      const ownerInfo = ownerId ? ownerInfoMap.get(ownerId) : null;
      return {
        ...shop,
        owner_id: ownerId,
        owner_name: ownerInfo?.owner_name || null,
        owner_email: ownerInfo?.owner_email || null,
        shop_email: ownerInfo?.owner_email || null,
      };
    });

    const pending = pendingFiltered.map((row: any) => {
      const ownerInfo = row.owner_id ? ownerInfoMap.get(row.owner_id) : null;
      return {
        ...row,
        owner_name: ownerInfo?.owner_name || null,
        owner_email: ownerInfo?.owner_email || null,
        shop_email: ownerInfo?.owner_email || null,
        photo_urls: pendingShopPhotoUrls(row.shop_photo_url),
      };
    });

    res.json({
      success: true,
      pending,
      approved: approvedWithOwners,
    });
  } catch (error: any) {
    console.error('Admin map shops fetch error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch admin map shops' });
  }
});

/**
 * GET /api/admin/dashboard-stats
 * Returns summary stats for the admin overview dashboard
 */
router.get('/dashboard-stats', authMiddleware, roleMiddleware(['admin']), async (_req: Request, res: Response) => {
  try {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    const signupBuckets: { date: string; label: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      signupBuckets.push({
        date: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        count: 0,
      });
    }
    const bucketIndex = new Map(signupBuckets.map((b, idx) => [b.date, idx]));

    const registrationBuckets: { date: string; label: string; count: number }[] = signupBuckets.map(
      (b) => ({ ...b, count: 0 }),
    );

    const [
      totalUsersRes,
      activeShopsRes,
      pendingApprovalsRes,
      approvedShopsRes,
      recentUsersRes,
      roleRowsRes,
      signupsWeekRes,
      apptsWeekRes,
      logs24Res,
      mapLayersRes,
      pendingByStatusRes,
      registrationsWeekRes,
    ] = await Promise.all([
      supabase.from('users').select('*', { count: 'exact', head: true }),
      supabase.from('shop_profiles').select('*', { count: 'exact', head: true }),
      supabase
        .from('pending_shop_registrations')
        .select('*', { count: 'exact', head: true })
        .in('status', ['pending', 'under_review']),
      supabase
        .from('pending_shop_registrations')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'approved'),
      supabase
        .from('users')
        .select('email, created_at, role')
        .order('created_at', { ascending: false })
        .limit(5),
      supabase.from('users').select('role'),
      supabase.from('users').select('created_at, role').gte('created_at', weekAgo),
      supabase.from('appointments').select('appointment_id', { count: 'exact', head: true }).gte('created_at', weekAgo),
      supabase.from('system_logs').select('severity').gte('created_at', dayAgo),
      supabase.from('add_on_map_layers').select('layer_type'),
      supabase.from('pending_shop_registrations').select('status'),
      supabase
        .from('pending_shop_registrations')
        .select('submission_date')
        .gte('submission_date', weekAgo),
    ]);

    const errors = [
      totalUsersRes.error,
      activeShopsRes.error,
      pendingApprovalsRes.error,
      approvedShopsRes.error,
      recentUsersRes.error,
      roleRowsRes.error,
      signupsWeekRes.error,
      apptsWeekRes.error,
      logs24Res.error,
      mapLayersRes.error,
      pendingByStatusRes.error,
      registrationsWeekRes.error,
    ].filter(Boolean);
    if (errors.length) throw errors[0];

    const usersByRole = { customer: 0, owner: 0, admin: 0 };
    for (const row of roleRowsRes.data || []) {
      const r = row.role as keyof typeof usersByRole;
      if (r in usersByRole) usersByRole[r]++;
    }

    const signupsByRoleWeek = { customer: 0, owner: 0, admin: 0 };
    for (const row of signupsWeekRes.data || []) {
      const day = String(row.created_at).slice(0, 10);
      const idx = bucketIndex.get(day);
      if (idx !== undefined) signupBuckets[idx].count++;
      const r = row.role as keyof typeof signupsByRoleWeek;
      if (r in signupsByRoleWeek) signupsByRoleWeek[r]++;
    }

    const logs24 = logs24Res.data || [];
    const logs24h = {
      total: logs24.length,
      info: logs24.filter(r => r.severity === 'info').length,
      warning: logs24.filter(r => r.severity === 'warning').length,
      critical: logs24.filter(r => r.severity === 'critical').length,
    };

    const layerCounts: Record<string, number> = {};
    for (const row of mapLayersRes.data || []) {
      const t = row.layer_type as string;
      layerCounts[t] = (layerCounts[t] || 0) + 1;
    }
    const infrastructureByType = Object.entries(layerCounts).map(([layer_type, count]) => ({
      layer_type,
      count,
    }));

    const shopQueue = { pending: 0, under_review: 0, approved: 0, rejected: 0 };
    for (const row of pendingByStatusRes.data || []) {
      const s = row.status as keyof typeof shopQueue;
      if (s in shopQueue) shopQueue[s]++;
    }

    for (const row of registrationsWeekRes.data || []) {
      const day = String(row.submission_date).slice(0, 10);
      const idx = bucketIndex.get(day);
      if (idx !== undefined) registrationBuckets[idx].count++;
    }

    res.json({
      success: true,
      stats: {
        total_users: totalUsersRes.count || 0,
        active_shops: activeShopsRes.count || 0,
        pending_approvals: pendingApprovalsRes.count || 0,
        approved_registrations: approvedShopsRes.count || 0,
        appointments_7d: apptsWeekRes.count || 0,
        logs_24h: logs24h.total,
      },
      recent_users: recentUsersRes.data || [],
      analytics: {
        users_by_role: usersByRole,
        signups_last_7_days: signupBuckets,
        signups_by_role_week: signupsByRoleWeek,
        shop_queue: shopQueue,
        registrations_last_7_days: registrationBuckets,
        logs_24h: logs24h,
        infrastructure_by_type: infrastructureByType,
        map_layers_total: (mapLayersRes.data || []).length,
      },
    });
  } catch (error: any) {
    console.error('Admin dashboard stats error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch dashboard stats' });
  }
});

/**
 * GET /api/admin/descriptive-analytics
 * Fleet-wide feedback themes & sentiment (descriptive lexicon analysis)
 */
router.get(
  '/descriptive-analytics',
  authMiddleware,
  roleMiddleware(['admin']),
  async (_req: Request, res: Response) => {
    try {
      const { data: results, error } = await supabase
        .from('analysis_results')
        .select('shop_id, sentiment_category, detected_themes, complaint_themes, compliment_themes');

      if (error) throw error;

      const { data: feedbacks } = await supabase
        .from('feedbacks')
        .select('emoji_rating, shop_id');

      const sentimentSummary: Record<string, number> = {
        very_positive: 0,
        positive: 0,
        neutral: 0,
        negative: 0,
        very_negative: 0,
      };
      const themeSummary: Record<string, number> = {};
      const complaintThemes: Record<string, number> = {};
      const complimentThemes: Record<string, number> = {};
      const perShop: Record<string, number> = {};

      (results || []).forEach((r: any) => {
        if (r.sentiment_category && sentimentSummary[r.sentiment_category] !== undefined) {
          sentimentSummary[r.sentiment_category]++;
        }
        perShop[r.shop_id] = (perShop[r.shop_id] || 0) + 1;

        const mergeThemes = (obj: Record<string, number> | null, target: Record<string, number>) => {
          if (!obj) return;
          Object.entries(obj).forEach(([k, v]) => {
            target[k] = (target[k] || 0) + Number(v);
          });
        };
        mergeThemes(r.detected_themes, themeSummary);
        mergeThemes(r.complaint_themes, complaintThemes);
        mergeThemes(r.compliment_themes, complimentThemes);
      });

      const emojiSummary: Record<string, number> = {
        'Very Poor': 0,
        Poor: 0,
        Neutral: 0,
        Good: 0,
        Excellent: 0,
      };
      (feedbacks || []).forEach((f: any) => {
        if (f.emoji_rating && emojiSummary[f.emoji_rating] !== undefined) {
          emojiSummary[f.emoji_rating]++;
        }
      });

      const shopIds = Object.keys(perShop);
      let topShops: { shop_id: string; shop_name: string; count: number }[] = [];
      if (shopIds.length > 0) {
        const { data: shops } = await supabase
          .from('shop_profiles')
          .select('shop_id, shop_name')
          .in('shop_id', shopIds);
        topShops = (shops || [])
          .map((s: any) => ({
            shop_id: s.shop_id,
            shop_name: s.shop_name,
            count: perShop[s.shop_id] || 0,
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5);
      }

      res.json({
        success: true,
        sentiment_summary: sentimentSummary,
        emoji_summary: emojiSummary,
        theme_summary: themeSummary,
        complaint_themes: complaintThemes,
        compliment_themes: complimentThemes,
        top_shops_by_reviews: topShops,
        total_analyzed: (results || []).length,
        total_feedbacks: (feedbacks || []).length,
      });
    } catch (err: any) {
      console.error('Admin descriptive analytics error:', err);
      res.status(500).json({ error: err.message || 'Failed to fetch descriptive analytics' });
    }
  }
);

/**
 * POST /api/admin/infrastructure/upload-photo
 * Upload restroom / vendo photo via service role (base64 JSON body).
 */
router.post(
  '/infrastructure/upload-photo',
  authMiddleware,
  roleMiddleware(['admin']),
  infrastructureUploadParser,
  validateRequest(InfrastructurePhotoUploadSchema),
  async (req: Request, res: Response) => {
    try {
      const { image_data, content_type, layer_type } = req.body;
      const buffer = parseBase64Image(image_data);

      if (buffer.length > MAX_PHOTO_UPLOAD_BYTES) {
        return res.status(400).json({
          error: `Image exceeds maximum size (${MAX_PHOTO_UPLOAD_BYTES / (1024 * 1024)} MB)`,
        });
      }

      const ext = extensionForMime(content_type);
      const folder = layer_type === 'public_restroom' ? 'restrooms' : 'peso-vendo';
      const objectPath = `${INFRA_PHOTO_PREFIX}/${folder}/${randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(INFRA_PHOTO_BUCKET)
        .upload(objectPath, buffer, {
          contentType: content_type,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        console.error('[Admin] Infrastructure photo upload error:', uploadError);
        throw uploadError;
      }

      const { data: publicData } = supabase.storage
        .from(INFRA_PHOTO_BUCKET)
        .getPublicUrl(objectPath);

      res.json({
        success: true,
        photo_url: publicData.publicUrl,
      });
    } catch (error: any) {
      console.error('Admin infrastructure photo upload error:', error);
      res.status(500).json({ error: error.message || 'Failed to upload photo' });
    }
  }
);

/**
 * GET /api/admin/infrastructure
 * Returns all add-on map layers for management
 */
router.get('/infrastructure', authMiddleware, roleMiddleware(['admin']), async (_req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('add_on_map_layers')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const enriched = await enrichLayersWithGallery(data || []);

    res.json({
      success: true,
      data: enriched,
    });
  } catch (error: any) {
    console.error('Admin infrastructure fetch error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch infrastructure data' });
  }
});

/**
 * GET /api/admin/infrastructure/:id
 * Returns a single map layer node
 */
router.get('/infrastructure/:id', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { data, error } = await supabase
      .from('add_on_map_layers')
      .select('*')
      .eq('layer_id', id)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, error: 'Infrastructure node not found' });
    }

    const [enriched] = await enrichLayersWithGallery([data]);
    res.json({ success: true, data: enriched });
  } catch (error: any) {
    console.error('Admin infrastructure fetch-by-id error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch infrastructure node' });
  }
});

/**
 * POST /api/admin/infrastructure
 * Create a new infrastructure node
 */
router.post(
  '/infrastructure',
  authMiddleware,
  roleMiddleware(['admin']),
  validateRequest(InfrastructureNodeSchema),
  async (req: Request, res: Response) => {
    try {
      const { name, layer_type, address, latitude, longitude, operating_hours, notes, photo_url, photo_urls, is_active, admin_user_id } =
        req.body;

      const adminId = await getAdminId(admin_user_id);
      const urls: string[] =
        Array.isArray(photo_urls) && photo_urls.length > 0
          ? photo_urls
          : photo_url
            ? [photo_url]
            : [];

      const insertRecord: Record<string, unknown> = {
        admin_id: adminId,
        name,
        layer_type,
        address,
        latitude,
        longitude,
        notes: composeNotesWithHours(notes, operating_hours),
        photo_url: urls[0] ?? null,
        is_active: is_active ?? true,
      };

      if ((await hasOperatingHoursColumn()) && operating_hours !== undefined) {
        insertRecord.operating_hours = operating_hours ?? null;
      }

      const { data, error } = await supabase
        .from('add_on_map_layers')
        .insert([insertRecord])
        .select()
        .single();

      if (error) {
        console.error('[Admin] Database insert error:', error);
        throw error;
      }

      if (urls.length > 0) {
        await syncInfrastructureGallery(data.layer_id, urls);
      }

      const [enriched] = await enrichLayersWithGallery([data]);

      await AuditService.logAdminAction(req.user!.user_id, 'MAP_LAYER_ADDED', data.layer_id, {
        name: data.name,
        type: data.layer_type,
        address: data.address,
        is_active: data.is_active ?? true,
      });

      res.json({
        success: true,
        message: 'Infrastructure node created successfully',
        data: enriched,
      });
    } catch (error: any) {
      console.error('Admin infrastructure create error:', error);
      res.status(500).json({ error: error.message || 'Failed to create infrastructure node' });
    }
  }
);

/**
 * PATCH /api/admin/infrastructure/:id
 * Update an existing infrastructure node
 */
router.patch(
  '/infrastructure/:id',
  authMiddleware,
  roleMiddleware(['admin']),
  validateRequest(InfrastructureNodeUpdateSchema),
  async (req: Request, res: Response) => {
    try {
      const layerId = String(req.params.id);
      const { name, layer_type, address, latitude, longitude, operating_hours, notes, photo_url, photo_urls, is_active } =
        req.body;

      const patch: Record<string, unknown> = {};
      if (name !== undefined) patch.name = name;
      if (layer_type !== undefined) patch.layer_type = layer_type;
      if (address !== undefined) patch.address = address;
      if (latitude !== undefined) patch.latitude = latitude;
      if (longitude !== undefined) patch.longitude = longitude;
      if (notes !== undefined || operating_hours !== undefined) {
        let effNotes = notes;
        let effHours = operating_hours;
        if (effNotes === undefined || effHours === undefined) {
          const { data: existing } = await supabase
            .from('add_on_map_layers')
            .select('*')
            .eq('layer_id', layerId)
            .maybeSingle();
          if (existing) {
            if (effNotes === undefined) effNotes = cleanNotesWithoutHours(existing.notes) ?? '';
            if (effHours === undefined) effHours = extractOperatingHours(existing) ?? undefined;
          }
        }
        patch.notes = composeNotesWithHours(effNotes, effHours);
        if ((await hasOperatingHoursColumn()) && operating_hours !== undefined) {
          patch.operating_hours = operating_hours ?? null;
        }
      }
      if (is_active !== undefined) patch.is_active = is_active;

      const galleryUpdate = Array.isArray(photo_urls);
      if (galleryUpdate) {
        patch.photo_url = photo_urls.length > 0 ? photo_urls[0] : null;
      } else if (photo_url !== undefined) {
        patch.photo_url = photo_url;
      }

      if (Object.keys(patch).length === 0 && !galleryUpdate) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      if (Object.keys(patch).length > 0) {
        const { error: patchErr } = await supabase
          .from('add_on_map_layers')
          .update(patch)
          .eq('layer_id', layerId);
        if (patchErr) throw patchErr;
      }

      if (galleryUpdate) {
        await syncInfrastructureGallery(layerId, photo_urls);
      } else if (photo_url !== undefined && !galleryUpdate) {
        const urls = photo_url ? [photo_url] : [];
        await syncInfrastructureGallery(layerId, urls);
      }

      const { data, error } = await supabase
        .from('add_on_map_layers')
        .select('*')
        .eq('layer_id', layerId)
        .single();

      if (error) throw error;

      const [enriched] = await enrichLayersWithGallery([data]);

      await AuditService.logAdminAction(req.user!.user_id, 'MAP_LAYER_UPDATED', layerId, {
        name: data.name,
        type: data.layer_type,
        address: data.address,
        is_active: data.is_active,
        changed_fields: Object.keys(patch),
        gallery_updated: galleryUpdate,
      });

      res.json({
        success: true,
        message: 'Infrastructure node updated successfully',
        data: enriched,
      });
    } catch (error: any) {
      console.error('Admin infrastructure update error:', error);
      res.status(500).json({ error: error.message || 'Failed to update infrastructure node' });
    }
  }
);

/**
 * DELETE /api/admin/infrastructure/:id
 * Remove an infrastructure node
 */
router.delete('/infrastructure/:id', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const layerId = String(req.params.id || '');

    const { data: existing, error: fetchErr } = await supabase
      .from('add_on_map_layers')
      .select('layer_id, name, layer_type, address')
      .eq('layer_id', layerId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;

    // Soft delete so records are not permanently removed from the system
    const { error } = await supabase
      .from('add_on_map_layers')
      .update({ is_active: false })
      .eq('layer_id', layerId);

    if (error) throw error;

    if (existing) {
      await AuditService.logAdminAction(req.user!.user_id, 'MAP_LAYER_REMOVED', layerId, {
        name: existing.name,
        type: existing.layer_type,
        address: existing.address,
      });
    }

    res.json({
      success: true,
      message: 'Infrastructure node deleted successfully',
    });
  } catch (error: any) {
    console.error('Admin infrastructure delete error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete infrastructure node' });
  }
});

const USER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function countActiveAdmins(excludeUserId?: string): Promise<number> {
  const { data, error } = await supabase
    .from('users')
    .select('user_id')
    .eq('role', 'admin')
    .eq('is_active', true);
  if (error) throw error;
  return (data || []).filter((u) => u.user_id !== excludeUserId).length;
}

/**
 * GET /api/admin/users
 * Fetch all platform users and merge their profile details
 */
router.get('/users', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('user_id, email, role, is_active, created_at, is_email_verified')
      .order('created_at', { ascending: false });

    if (usersError) throw usersError;

    // Fetch profiles in parallel (include profile photos and IDs where available)
    const [customerRes, ownerRichRes, adminRes] = await Promise.all([
      supabase.from('customer_profile').select('customer_id, user_id, full_name, contact_number, profile_image_url'),
      supabase.from('owner_profile').select('owner_id, user_id, full_name, contact_number, profile_picture'),
      supabase.from('admin_profile').select('admin_id, user_id, full_name, contact_number'),
    ]);

    if (customerRes.error) throw customerRes.error;
    if (adminRes.error) throw adminRes.error;

    type OwnerProfileRow = {
      owner_id?: string;
      user_id: string;
      full_name: string;
      contact_number: string | null;
      profile_picture?: string | null;
    };
    let ownerProfiles: OwnerProfileRow[] = ownerRichRes.data || [];
    if (ownerRichRes.error) {
      if (ownerRichRes.error.code === '42703') {
        const ownerFallback = await supabase
          .from('owner_profile')
          .select('owner_id, user_id, full_name, contact_number');
        if (ownerFallback.error) throw ownerFallback.error;
        ownerProfiles = ownerFallback.data || [];
      } else {
        throw ownerRichRes.error;
      }
    }

    const customerMap = new Map((customerRes.data || []).map((p) => [p.user_id, p]));
    const ownerMap = new Map(ownerProfiles.map((p) => [p.user_id, p]));
    const adminMap = new Map((adminRes.data || []).map((p) => [p.user_id, p]));
    const allOwnerIds = ownerProfiles.map((p) => p.owner_id).filter(Boolean) as string[];
    const rejectionsByOwnerUsers = await getBatchOwnerRejections(allOwnerIds);

    const enrichedUsers = users.map((u) => {
      const profile =
        u.role === 'customer' ? customerMap.get(u.user_id) :
        u.role === 'owner' ? ownerMap.get(u.user_id) :
        u.role === 'admin' ? adminMap.get(u.user_id) :
        customerMap.get(u.user_id) || ownerMap.get(u.user_id) || adminMap.get(u.user_id);

      const profile_image_url =
        u.role === 'customer' ? customerMap.get(u.user_id)?.profile_image_url :
        u.role === 'owner' ? ownerMap.get(u.user_id)?.profile_picture :
        null;

      const linked_profiles = {
        has_customer: customerMap.has(u.user_id),
        has_owner: ownerMap.has(u.user_id),
      };

      const ownerProf = ownerMap.get(u.user_id);
      const rejSummary = ownerProf?.owner_id ? rejectionsByOwnerUsers.get(ownerProf.owner_id) : null;

      let clearance: string;
      if (u.role === 'admin') {
        clearance = 'admin';
      } else if (linked_profiles.has_customer && linked_profiles.has_owner) {
        clearance = 'owner/customer';
      } else if (linked_profiles.has_owner) {
        clearance = 'owner';
      } else if (linked_profiles.has_customer) {
        clearance = 'customer';
      } else {
        clearance = 'none';
      }

      return {
        ...u,
        owner_id: ownerProf?.owner_id || null,
        customer_id: customerMap.get(u.user_id)?.customer_id || null,
        full_name: profile?.full_name || 'Unknown User',
        contact_number: profile?.contact_number || null,
        profile_image_url: profile_image_url || null,
        linked_profiles,
        clearance,
        rejection_count: rejSummary?.rejection_count ?? 0,
      };
    });

    res.json({ success: true, data: enrichedUsers });
  } catch (error: any) {
    console.error('Admin fetch users error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch users' });
  }
});

/**
 * PATCH /api/admin/users/:id/status
 * Toggle active status for a user
 */
router.patch('/users/:id/status', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '');
    const { is_active } = req.body;

    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active must be a boolean' });
    }

    if (req.user!.user_id === id && !is_active) {
      return res.status(403).json({ error: 'You cannot suspend your own account' });
    }

    const { data: targetUser } = await supabase
      .from('users')
      .select('role, is_active')
      .eq('user_id', id)
      .maybeSingle();

    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!is_active && targetUser.role === 'admin' && targetUser.is_active) {
      const remaining = await countActiveAdmins(id);
      if (remaining === 0) {
        return res.status(409).json({ error: 'Cannot suspend the last active admin' });
      }
    }

    const { data, error } = await supabase
      .from('users')
      .update({ is_active })
      .eq('user_id', id)
      .select('user_id, is_active, role, email')
      .single();

    if (error) throw error;

    if (!is_active) {
      await supabase.from('refresh_tokens').delete().eq('user_id', id);
    }

    if (targetUser.role === 'owner') {
      const { data: ownerProfile } = await supabase
        .from('owner_profile')
        .select('owner_id')
        .eq('user_id', id)
        .maybeSingle();

      if (ownerProfile) {
        if (!is_active) {
          await supabase
            .from('owner_profile')
            .update({ registration_status: 'suspended' })
            .eq('owner_id', ownerProfile.owner_id);
        } else {
          const { data: approvedBiz } = await supabase
            .from('approved_business_records')
            .select('business_id')
            .eq('owner_id', ownerProfile.owner_id)
            .maybeSingle();
          await supabase
            .from('owner_profile')
            .update({
              registration_status: approvedBiz ? 'approved' : 'pending',
            })
            .eq('owner_id', ownerProfile.owner_id);
        }
      }
    }

    const notifyTitle = is_active ? 'Account reactivated' : 'Account suspended';
    const notifyBody =
      targetUser.role === 'owner'
        ? is_active
          ? 'Your owner account is active again. Your carwash can appear on the map when approved.'
          : 'Your owner account was suspended by an administrator. Your carwash is hidden from the map and you cannot sign in until reactivated.'
        : is_active
          ? 'Your customer account is active again. You can book and use the app as usual.'
          : 'Your customer account was suspended by an administrator. You cannot sign in until your account is reactivated.';

    const targetRole = targetUser.role === 'owner' ? 'owner' : targetUser.role === 'customer' ? 'customer' : 'all';
    await createNotification(id, notifyTitle, notifyBody, 'system', targetRole);

    await AuditService.logAdminAction(req.user!.user_id, 'USER_STATUS_TOGGLE', String(id), {
      is_active,
      target_user_id: id,
      role: targetUser.role,
    });

    res.json({ success: true, data });
  } catch (error: any) {
    console.error('Admin update user status error:', error);
    res.status(500).json({ error: error.message || 'Failed to update user status' });
  }
});

/**
 * DELETE /api/admin/users/:id
 * Permanently remove a user (guarded)
 */
router.delete('/users/:id', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '');
    const scope = req.query.scope === 'customer_only' ? 'customer_only' : 'full';
    if (!USER_UUID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    if (req.user!.user_id === id) {
      return res.status(403).json({ error: 'You cannot delete your own account' });
    }

    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('user_id, email, role, is_active')
      .eq('user_id', id)
      .maybeSingle();

    if (userErr) throw userErr;
    if (!userRow) return res.status(404).json({ error: 'User not found' });

    const [{ data: customerProfile }, { data: ownerProfile }] = await Promise.all([
      supabase.from('customer_profile').select('customer_id').eq('user_id', id).maybeSingle(),
      supabase.from('owner_profile').select('owner_id').eq('user_id', id).maybeSingle(),
    ]);

    if (scope === 'customer_only') {
      if (!customerProfile) {
        return res.status(404).json({ error: 'No customer profile found for this account.' });
      }
      if (!ownerProfile) {
        return res.status(400).json({
          error: 'This account has no owner profile. Use full removal if you want to delete the entire login.',
        });
      }

      const { error: profileDeleteErr } = await supabase
        .from('customer_profile')
        .delete()
        .eq('customer_id', customerProfile.customer_id);
      if (profileDeleteErr) throw profileDeleteErr;

      const { error: roleErr } = await supabase
        .from('users')
        .update({ role: 'owner' })
        .eq('user_id', id);
      if (roleErr) throw roleErr;

      await AuditService.logAdminAction(req.user!.user_id, 'CUSTOMER_PROFILE_REMOVED', id, {
        email: userRow.email,
        preserved_owner_id: ownerProfile.owner_id,
      });

      return res.json({
        success: true,
        message: 'Customer profile removed. Owner account and shop access preserved.',
        scope: 'customer_only',
      });
    }

    if (userRow.role === 'admin' && userRow.is_active) {
      const remaining = await countActiveAdmins(id);
      if (remaining === 0) {
        return res.status(409).json({ error: 'Cannot delete the last active admin' });
      }
    }

    const isSoft = req.query.soft === 'true' && req.query.permanent !== 'true';

    if (!isSoft) {
      // Hard delete by default: cascade all associated records so the email can be re-registered or wiped completely
      await supabase.from('refresh_tokens').delete().eq('user_id', id);
      await supabase.from('notifications').delete().eq('user_id', id);

      if (ownerProfile?.owner_id) {
        // 1. Find all approved business records for this owner
        const { data: approvedBiz } = await supabase
          .from('approved_business_records')
          .select('business_id, pending_id')
          .eq('owner_id', ownerProfile.owner_id);
        const bizIds = (approvedBiz || []).map((b: any) => b.business_id);

        // 2. Find all shop profiles linked through approved businesses
        let shopIds: string[] = [];
        if (bizIds.length > 0) {
          const { data: shops } = await supabase
            .from('shop_profiles')
            .select('shop_id')
            .in('business_id', bizIds);
          shopIds = (shops || []).map((s: any) => s.shop_id);
        }

        // 3. Clean up child records of all shops belonging to this owner
        if (shopIds.length > 0) {
          await supabase.from('analysis_results').delete().in('shop_id', shopIds);
          await supabase.from('feedbacks').delete().in('shop_id', shopIds);
          await supabase.from('point_transactions').delete().in('shop_id', shopIds);
          await supabase.from('customer_shop_rewards').delete().in('shop_id', shopIds);
          await supabase.from('service_records').delete().in('shop_id', shopIds);
          await supabase.from('queue').delete().in('shop_id', shopIds);
          await supabase.from('walk_ins').delete().in('shop_id', shopIds);
          await supabase.from('appointments').delete().in('shop_id', shopIds);
          await supabase.from('employees').delete().in('shop_id', shopIds);
          await supabase.from('operating_hours').delete().in('shop_id', shopIds);
          await supabase.from('services').delete().in('shop_id', shopIds);
          await supabase.from('shop_gallery_photos').delete().in('shop_id', shopIds);
          await supabase.from('announcements').delete().in('shop_id', shopIds);
          await supabase.from('shop_profiles').delete().in('shop_id', shopIds);
        }

        if (bizIds.length > 0) {
          await supabase.from('approved_business_records').delete().in('business_id', bizIds);
        }

        // 4. Find and purge all rejection history & pending registrations
        const { data: pendings } = await supabase
          .from('pending_shop_registrations')
          .select('pending_id')
          .eq('owner_id', ownerProfile.owner_id);
        const pendingIds = (pendings || []).map((p: any) => p.pending_id);
        if (pendingIds.length > 0) {
          await supabase.from('system_logs').delete().in('target_id', pendingIds);
          await supabase.from('audit_logs').delete().in('target_id', pendingIds);
          await supabase.from('pending_shop_registrations').delete().in('pending_id', pendingIds);
        }
        await supabase.from('pending_shop_registrations').delete().eq('owner_id', ownerProfile.owner_id);

        await supabase.from('system_logs').delete().eq('target_id', ownerProfile.owner_id);
        await supabase.from('audit_logs').delete().eq('target_id', ownerProfile.owner_id);
        await supabase.from('owner_profile').delete().eq('owner_id', ownerProfile.owner_id);
      }

      if (customerProfile?.customer_id) {
        await supabase.from('analysis_results').delete().in('feedback_id', (
          (await supabase.from('feedbacks').select('feedback_id').eq('customer_id', customerProfile.customer_id)).data || []
        ).map((f: any) => f.feedback_id));
        await supabase.from('feedbacks').delete().eq('customer_id', customerProfile.customer_id);
        await supabase.from('point_transactions').delete().eq('customer_id', customerProfile.customer_id);
        await supabase.from('customer_shop_rewards').delete().eq('customer_id', customerProfile.customer_id);
        await supabase.from('rewards').delete().eq('customer_id', customerProfile.customer_id);
        await supabase.from('appointments').delete().eq('customer_id', customerProfile.customer_id);
        await supabase.from('service_records').delete().eq('customer_id', customerProfile.customer_id);
        await supabase.from('customer_profile').delete().eq('customer_id', customerProfile.customer_id);
      }

      await supabase.from('system_logs').delete().eq('actor_id', id);
      await supabase.from('audit_logs').delete().eq('actor_id', id);

      const { error: finalDeleteErr } = await supabase.from('users').delete().eq('user_id', id);
      if (finalDeleteErr) {
        console.error('Final user delete error:', finalDeleteErr);
        throw finalDeleteErr;
      }

      await AuditService.logAdminAction(req.user!.user_id, 'USER_PERMANENTLY_PURGED', id, {
        email: userRow.email,
        role: userRow.role,
        permanent: true,
      });

      return res.json({
        success: true,
        message: `Account for ${userRow.email} has been permanently deleted from the database.`,
        permanent: true,
      });
    }

    // Soft-deactivate user rather than hard-deleting so audit logs, queue and appointments remain preserved
    await supabase.from('refresh_tokens').delete().eq('user_id', id);

    const { error: deactivateErr } = await supabase
      .from('users')
      .update({ is_active: false })
      .eq('user_id', id);
    if (deactivateErr) throw deactivateErr;

    if (ownerProfile?.owner_id) {
      await supabase
        .from('owner_profile')
        .update({ registration_status: 'deactivated' })
        .eq('owner_id', ownerProfile.owner_id);

      await supabase
        .from('shop_profiles')
        .update({ manual_status: 'closed', accepting_bookings: false })
        .eq('owner_id', ownerProfile.owner_id);
    }

    await AuditService.logAdminAction(req.user!.user_id, 'USER_DEACTIVATED', id, {
      email: userRow.email,
      role: userRow.role,
      soft_deleted: true,
      had_owner_profile: !!ownerProfile,
      had_customer_profile: !!customerProfile,
    });

    res.json({ success: true, message: 'User record deactivated and archived. System history preserved.' });
  } catch (error: any) {
    console.error('Admin delete user error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete user' });
  }
});

/**
 * GET /api/admin/users/check-rejections
 * Allows the Admin to preview previous rejections for an email or owner_id.
 * Must be registered before `/users/:id` so Express does not treat "check-rejections" as a UUID.
 */
router.get('/users/check-rejections', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    const ownerIdParam = typeof req.query.owner_id === 'string' ? req.query.owner_id.trim() : '';

    let targetOwnerId: string | null = ownerIdParam || null;
    let userRow: any = null;

    if (!targetOwnerId && email) {
      const { data: u } = await supabase.from('users').select('user_id, email').eq('email', email).maybeSingle();
      if (u) {
        userRow = u;
        const { data: op } = await supabase.from('owner_profile').select('owner_id').eq('user_id', u.user_id).maybeSingle();
        if (op) {
          targetOwnerId = op.owner_id;
        }
      }
    }

    if (!targetOwnerId) {
      return res.json({
        success: true,
        rejection_count: 0,
        rejections: [],
        owner_id: null,
      });
    }

    const summary = await getOwnerRejectionHistory(targetOwnerId);
    res.json({
      success: true,
      owner_id: targetOwnerId,
      user_id: userRow?.user_id || null,
      rejection_count: summary.rejection_count,
      rejections: summary.rejections,
    });
  } catch (error: any) {
    console.error('Check rejections error:', error);
    res.status(500).json({ error: error.message || 'Failed to check rejection history' });
  }
});

/**
 * GET /api/admin/users/:id
 * Fetch a single user with role-specific profile, linked shops (for owners),
 * pending registrations, rewards (for customers), and lightweight aggregates
 * (staff/service counts per shop, appointment status counts).
 */
router.get('/users/:id', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '');
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(id)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('user_id, email, role, is_active, created_at, is_email_verified, google_id, password_hash, updated_at')
      .eq('user_id', id)
      .maybeSingle();

    if (userErr) throw userErr;
    if (!userRow) return res.status(404).json({ error: 'User not found' });

    const user = {
      user_id: userRow.user_id,
      email: userRow.email,
      role: userRow.role,
      is_active: userRow.is_active,
      created_at: userRow.created_at,
      updated_at: userRow.updated_at,
      is_email_verified: userRow.is_email_verified,
      has_google: !!userRow.google_id,
      has_password: !!userRow.password_hash,
    };

    type Detail = {
      user: typeof user;
      profile: any | null;
      owner_profile?: any | null;
      customer_profile?: any | null;
      admin_profile?: any | null;
      owner_id?: string | null;
      customer_id?: string | null;
      shops?: any[];
      pending_shops?: any[];
      rewards?: any | null;
      appointment_stats?: Record<string, number>;
      linked_profiles?: { has_owner: boolean; has_customer: boolean };
    };
    const detail: Detail = { user, profile: null };

    const [{ data: linkedOwnerProfile }, { data: linkedCustomerProfile }, { data: linkedAdminProfile }] = await Promise.all([
      supabase.from('owner_profile').select('owner_id, registration_status, full_name').eq('user_id', id).maybeSingle(),
      supabase.from('customer_profile').select('customer_id, full_name').eq('user_id', id).maybeSingle(),
      supabase.from('admin_profile').select('admin_id, full_name').eq('user_id', id).maybeSingle(),
    ]);
    detail.linked_profiles = {
      has_owner: !!linkedOwnerProfile,
      has_customer: !!linkedCustomerProfile,
    };

    let ownerProfile: any = null;
    let customerProfile: any = null;
    let adminProfile: any = null;

    // 1. Fetch Owner Profile & Shop details if owner profile exists or user role is owner
    if (userRow.role === 'owner' || linkedOwnerProfile) {
      const ownerFullSelect =
        'owner_id, full_name, contact_number, government_id_type, government_id_number, registration_status, date_registered, profile_picture';
      const ownerSafeSelect =
        'owner_id, full_name, contact_number, government_id_type, government_id_number, registration_status, date_registered';

      const ownerRich = await supabase
        .from('owner_profile')
        .select(ownerFullSelect)
        .eq('user_id', id)
        .maybeSingle();

      if (ownerRich.error && ownerRich.error.code === '42703') {
        const ownerFallback = await supabase
          .from('owner_profile')
          .select(ownerSafeSelect)
          .eq('user_id', id)
          .maybeSingle();
        if (ownerFallback.error) throw ownerFallback.error;
        ownerProfile = ownerFallback.data;
      } else if (ownerRich.error) {
        throw ownerRich.error;
      } else {
        ownerProfile = ownerRich.data;
      }

      if (ownerProfile?.owner_id) {
        const pendingFullSelect =
          'pending_id, shop_name, shop_address, contact_number, status, submission_date, review_notes, queue_capacity, business_permit_url, personal_id_type, personal_id_front_url, personal_id_back_url, shop_photo_url, latitude, longitude';
        const pendingSafeSelect =
          'pending_id, shop_name, shop_address, contact_number, status, submission_date, review_notes';

        const [approvedRes, pendingRichRes] = await Promise.all([
          supabase
            .from('approved_business_records')
            .select('business_id, approval_date')
            .eq('owner_id', ownerProfile.owner_id),
          supabase
            .from('pending_shop_registrations')
            .select(pendingFullSelect)
            .eq('owner_id', ownerProfile.owner_id)
            .order('submission_date', { ascending: false }),
        ]);

        if (approvedRes.error) throw approvedRes.error;

        let pendingRows: any[] = [];
        if (pendingRichRes.error && pendingRichRes.error.code === '42703') {
          console.warn('[Admin] pending_shop_registrations missing newer columns; retrying with safe select.');
          const fallback = await supabase
            .from('pending_shop_registrations')
            .select(pendingSafeSelect)
            .eq('owner_id', ownerProfile.owner_id)
            .order('submission_date', { ascending: false });
          if (fallback.error) throw fallback.error;
          pendingRows = (fallback.data || []).map(r => ({
            ...r,
            queue_capacity: null,
            business_permit_url: null,
            personal_id_type: null,
            personal_id_front_url: null,
            personal_id_back_url: null,
            shop_photo_url: null,
            latitude: null,
            longitude: null,
          }));
        } else if (pendingRichRes.error) {
          throw pendingRichRes.error;
        } else {
          pendingRows = pendingRichRes.data || [];
        }

        detail.pending_shops = pendingRows.map(p => ({
          ...p,
          owner_id: ownerProfile.owner_id,
          owner_name: ownerProfile.full_name,
          owner_email: userRow.email,
          shop_email: userRow.email,
        }));

        if (ownerProfile && pendingRows.length > 0) {
          const idType =
            pendingRows.find((r: { personal_id_type?: string | null }) => r.personal_id_type)
              ?.personal_id_type ?? pendingRows[0]?.personal_id_type;
          if (idType && !ownerProfile.government_id_type) {
            ownerProfile.government_id_type = idType;
          }
        }

        const approvalByBusinessId = new Map<string, string>();
        const businessIds = (approvedRes.data || []).map(b => {
          approvalByBusinessId.set(b.business_id, b.approval_date);
          return b.business_id;
        });

        if (businessIds.length === 0) {
          detail.shops = [];
        } else {
          const shopFullSelect =
            'shop_id, business_id, shop_name, shop_description, shop_address, latitude, longitude, contact_number, queue_capacity, rules_description, grants_reward_points, accepts_point_redemption, min_points_for_redemption, reward_type, reward_value, shop_photo_url, created_at, updated_at';
          const shopSafeSelect =
            'shop_id, business_id, shop_name, shop_description, shop_address, latitude, longitude, contact_number, queue_capacity, rules_description, shop_photo_url, created_at, updated_at';

          let shops: any[] | null = null;
          const shopsRich = await supabase
            .from('shop_profiles')
            .select(shopFullSelect)
            .in('business_id', businessIds)
            .order('created_at', { ascending: false });

          if (shopsRich.error && shopsRich.error.code === '42703') {
            const shopsFallback = await supabase
              .from('shop_profiles')
              .select(shopSafeSelect)
              .in('business_id', businessIds)
              .order('created_at', { ascending: false });
            if (shopsFallback.error) throw shopsFallback.error;
            shops = (shopsFallback.data || []).map((s: any) => ({
              ...s,
              grants_reward_points: true,
              accepts_point_redemption: true,
              min_points_for_redemption: null,
              reward_type: 'points',
              reward_value: null,
            }));
          } else if (shopsRich.error) {
            throw shopsRich.error;
          } else {
            shops = shopsRich.data || [];
          }

          const shopIds = (shops || []).map(s => s.shop_id);
          let serviceCountByShop = new Map<string, number>();
          let staffCountByShop = new Map<string, number>();
          let servicesByShop = new Map<string, any[]>();

          if (shopIds.length > 0) {
            const [servicesRes, employeesRes] = await Promise.all([
              supabase
                .from('services')
                .select('service_id, shop_id, service_name, price, estimated_duration_minutes, is_active')
                .in('shop_id', shopIds)
                .order('is_active', { ascending: false }),
              supabase.from('employees').select('shop_id, is_active').in('shop_id', shopIds),
            ]);
            if (servicesRes.error) throw servicesRes.error;
            if (employeesRes.error) throw employeesRes.error;

            for (const row of servicesRes.data || []) {
              serviceCountByShop.set(row.shop_id, (serviceCountByShop.get(row.shop_id) || 0) + 1);
              const list = servicesByShop.get(row.shop_id) || [];
              if (list.length < 8) {
                list.push({
                  service_id: row.service_id,
                  service_name: row.service_name,
                  price: row.price,
                  estimated_duration_minutes: row.estimated_duration_minutes,
                  is_active: row.is_active !== false,
                });
                servicesByShop.set(row.shop_id, list);
              }
            }
            for (const row of employeesRes.data || []) {
              if (row.is_active === false) continue;
              staffCountByShop.set(row.shop_id, (staffCountByShop.get(row.shop_id) || 0) + 1);
            }
          }

          detail.shops = (shops || []).map(s => ({
            ...s,
            owner_id: ownerProfile.owner_id,
            owner_name: ownerProfile.full_name,
            owner_email: userRow.email,
            shop_email: userRow.email,
            approval_date: approvalByBusinessId.get(s.business_id) || null,
            service_count: serviceCountByShop.get(s.shop_id) || 0,
            staff_count: staffCountByShop.get(s.shop_id) || 0,
            services: servicesByShop.get(s.shop_id) || [],
          }));

          if (detail.pending_shops && detail.shops) {
            for (const ps of detail.pending_shops) {
              if (!ps.shop_photo_url) {
                const match = detail.shops.find((s: any) => s.shop_name === ps.shop_name || s.business_id === ps.business_id);
                if (match?.shop_photo_url) ps.shop_photo_url = match.shop_photo_url;
              }
            }
          }
        }
      }
    }

    // 2. Fetch Customer Profile & Rewards/Bookings if customer profile exists or user role is customer
    if (userRow.role === 'customer' || linkedCustomerProfile) {
      const fullSelect = 'customer_id, full_name, contact_number, profile_image_url, current_latitude, current_longitude, location_updated_at, date_registered';
      const safeSelect = 'customer_id, full_name, contact_number, profile_image_url, current_latitude, current_longitude, date_registered';

      let custProf: any = null;
      const firstAttempt = await supabase
        .from('customer_profile')
        .select(fullSelect)
        .eq('user_id', id)
        .maybeSingle();

      if (firstAttempt.error && firstAttempt.error.code === '42703') {
        const fallback = await supabase
          .from('customer_profile')
          .select(safeSelect)
          .eq('user_id', id)
          .maybeSingle();
        if (fallback.error) throw fallback.error;
        custProf = fallback.data ? { ...fallback.data, location_updated_at: null } : null;
      } else if (firstAttempt.error) {
        throw firstAttempt.error;
      } else {
        custProf = firstAttempt.data;
      }

      customerProfile = custProf;

      if (customerProfile?.customer_id) {
        const [rewardsRes, apptsRes] = await Promise.all([
          supabase
            .from('rewards')
            .select('reward_id, total_points_earned, total_points_redeemed, current_balance, last_updated')
            .eq('customer_id', customerProfile.customer_id)
            .maybeSingle(),
          supabase
            .from('appointments')
            .select('status')
            .eq('customer_id', customerProfile.customer_id),
        ]);
        if (rewardsRes.error) throw rewardsRes.error;
        if (apptsRes.error) throw apptsRes.error;

        detail.rewards = rewardsRes.data || null;

        const stats: Record<string, number> = {
          total: 0, booked: 0, confirmed: 0, in_progress: 0, completed: 0, cancelled: 0, no_show: 0,
        };
        for (const row of apptsRes.data || []) {
          stats.total += 1;
          if (row.status && stats[row.status] !== undefined) stats[row.status] += 1;
        }
        detail.appointment_stats = stats;
      } else {
        detail.rewards = null;
        detail.appointment_stats = { total: 0, booked: 0, confirmed: 0, in_progress: 0, completed: 0, cancelled: 0, no_show: 0 };
      }
    }

    // 3. Fetch Admin profile if admin
    if (userRow.role === 'admin' || linkedAdminProfile) {
      const { data: adminP, error: adminErr } = await supabase
        .from('admin_profile')
        .select('admin_id, full_name, contact_number, date_assigned')
        .eq('user_id', id)
        .maybeSingle();
      if (adminErr) throw adminErr;
      adminProfile = adminP || null;
    }

    const resolvedOwnerId = ownerProfile?.owner_id || linkedOwnerProfile?.owner_id || null;
    const resolvedCustomerId = customerProfile?.customer_id || linkedCustomerProfile?.customer_id || null;

    (detail as any).owner_profile = ownerProfile || null;
    (detail as any).customer_profile = customerProfile || null;
    (detail as any).admin_profile = adminProfile || null;
    (detail as any).owner_id = resolvedOwnerId;
    (detail as any).customer_id = resolvedCustomerId;
    (detail.user as any).owner_id = resolvedOwnerId;
    (detail.user as any).customer_id = resolvedCustomerId;

    let rejectionSummary = { rejection_count: 0, rejections: [] as any[] };
    if (resolvedOwnerId) {
      rejectionSummary = await getOwnerRejectionHistory(resolvedOwnerId);
    }
    (detail as any).rejection_count = rejectionSummary.rejection_count;
    (detail as any).rejections = rejectionSummary.rejections;
    if (ownerProfile) {
      ownerProfile.rejection_count = rejectionSummary.rejection_count;
      ownerProfile.rejections = rejectionSummary.rejections;
    }

    if (userRow.role === 'owner') {
      detail.profile = ownerProfile || customerProfile || adminProfile;
    } else if (userRow.role === 'customer') {
      detail.profile = customerProfile || ownerProfile || adminProfile;
    } else if (userRow.role === 'admin') {
      detail.profile = adminProfile || ownerProfile || customerProfile;
    } else {
      detail.profile = ownerProfile || customerProfile || adminProfile;
    }

    res.json({ success: true, data: detail });
  } catch (error: any) {
    console.error('Admin fetch user detail error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch user detail' });
  }
});

/**
 * POST /api/admin/users/create-owner
 * Allows the Admin to provision an owner account directly while inspecting/preserving rejection history.
 */
router.post('/users/create-owner', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { full_name, email, contact_number, password } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(full_name || '').trim();
    const cleanPhone = String(contact_number || '').trim();
    const cleanPassword = String(password || '').trim();

    if (!cleanEmail || !cleanName) {
      return res.status(400).json({ error: 'Full name and email are required' });
    }
    if (!cleanPassword || cleanPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    // Check if user already exists
    const { data: existingUser } = await supabase
      .from('users')
      .select('user_id, email, role')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingUser) {
      const { data: existingOwner } = await supabase
        .from('owner_profile')
        .select('owner_id')
        .eq('user_id', existingUser.user_id)
        .maybeSingle();

      if (existingOwner) {
        const history = await getOwnerRejectionHistory(existingOwner.owner_id);
        return res.status(409).json({
          error: 'An owner account already exists with this email.',
          rejection_count: history.rejection_count,
          rejections: history.rejections,
          owner_id: existingOwner.owner_id,
        });
      }

      // Upgrade existing customer to dual-role owner
      const { data: newOwnerProfile, error: ownerProfErr } = await supabase
        .from('owner_profile')
        .insert([{
          user_id: existingUser.user_id,
          full_name: cleanName,
          contact_number: cleanPhone || null,
          registration_status: 'pending',
          date_registered: new Date().toISOString(),
        }])
        .select()
        .single();

      if (ownerProfErr) throw ownerProfErr;

      await AuditService.logAdminAction(req.user!.user_id, 'OWNER_ACCOUNT_CREATED', existingUser.user_id, {
        email: cleanEmail,
        upgraded_from_customer: true,
        owner_id: newOwnerProfile.owner_id,
      });

      const history = await getOwnerRejectionHistory(newOwnerProfile.owner_id);
      return res.json({
        success: true,
        message: 'Owner profile added to existing user account.',
        user_id: existingUser.user_id,
        owner_id: newOwnerProfile.owner_id,
        rejection_count: history.rejection_count,
        rejections: history.rejections,
      });
    }

    // Create brand new user
    const password_hash = await hashPassword(cleanPassword);
    const { data: newUser, error: userErr } = await supabase
      .from('users')
      .insert([{
        email: cleanEmail,
        password_hash,
        role: 'owner',
        is_active: true,
        is_email_verified: true,
        created_at: new Date().toISOString(),
      }])
      .select('user_id, email, role, is_active, created_at')
      .single();

    if (userErr) throw userErr;

    const { data: newOwnerProfile, error: ownerErr } = await supabase
      .from('owner_profile')
      .insert([{
        user_id: newUser.user_id,
        full_name: cleanName,
        contact_number: cleanPhone || null,
        registration_status: 'pending',
        date_registered: new Date().toISOString(),
      }])
      .select()
      .single();

    if (ownerErr) throw ownerErr;

    await AuditService.logAdminAction(req.user!.user_id, 'OWNER_ACCOUNT_CREATED', newUser.user_id, {
      email: cleanEmail,
      owner_id: newOwnerProfile.owner_id,
    });

    const history = await getOwnerRejectionHistory(newOwnerProfile.owner_id);

    res.json({
      success: true,
      message: 'Owner account created successfully.',
      user: newUser,
      owner_id: newOwnerProfile.owner_id,
      rejection_count: history.rejection_count,
      rejections: history.rejections,
    });
  } catch (error: any) {
    console.error('Create owner error:', error);
    res.status(500).json({ error: error.message || 'Failed to create owner account' });
  }
});

/**
 * POST /api/admin/announcements/broadcast
 * Send a global announcement to targeted users
 */
router.post('/announcements/broadcast', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { title, body, target_audience } = req.body;

    if (!title || !body || !target_audience) {
      return res.status(400).json({ error: 'Title, body, and target_audience are required' });
    }

    // Determine role filter
    let roleFilter: string[] = [];
    if (target_audience === 'all') {
      roleFilter = ['customer', 'owner'];
    } else if (target_audience === 'customers') {
      roleFilter = ['customer'];
    } else if (target_audience === 'owners') {
      roleFilter = ['owner'];
    } else {
      return res.status(400).json({ error: 'Invalid target_audience' });
    }

    // Fetch targeted users
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('user_id')
      .in('role', roleFilter)
      .eq('is_active', true); // Only send to active users

    if (usersError) throw usersError;
    if (!users || users.length === 0) {
      return res.json({ success: true, message: 'No users found matching the target audience.', count: 0 });
    }

    // Construct notification payloads
    const notifications = users.map(u => ({
      user_id: u.user_id,
      title,
      body,
      type: 'announcement'
    }));

    // Bulk insert
    const { error: insertError } = await supabase
      .from('notifications')
      .insert(notifications);

    if (insertError) throw insertError;

    await AuditService.logAdminAction(req.user!.user_id, 'ANNOUNCEMENT_BROADCAST', undefined, {
      target_audience,
      title,
      recipients: notifications.length,
    });

    res.json({
      success: true,
      message: `Broadcast successfully sent to ${notifications.length} users.`,
      count: notifications.length
    });
  } catch (error: any) {
    console.error('Admin broadcast error:', error);
    res.status(500).json({ error: error.message || 'Failed to send broadcast' });
  }
});

/**
 * GET /api/admin/maintenance
 * Fetch current maintenance status
 */
router.get('/maintenance', authMiddleware, roleMiddleware(['admin']), async (_req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const status = await SystemSettingsService.getMaintenanceStatus();
    console.log('📡 [AdminAPI] Sending status to UI:', JSON.stringify(status));
    res.json({ success: true, status });
  } catch (error: any) {
    console.error('❌ [AdminAPI] GET Maintenance Error:', error);
    res.status(500).json({ error: 'Failed to fetch maintenance status' });
  }
});

/**
 * POST /api/admin/maintenance
 * Update maintenance status
 */
router.post('/maintenance', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const raw = req.body?.enabled;
    const message =
      typeof req.body?.message === 'string'
        ? req.body.message
        : req.body?.message != null
          ? String(req.body.message)
          : '';

    if (raw === undefined || raw === null) {
      return res.status(400).json({ error: 'Invalid payload: enabled status missing' });
    }

    const enabled =
      raw === true ||
      raw === 'true' ||
      raw === 1 ||
      raw === '1';

    console.log(`🛡️ [Maintenance] Attempting update: enabled=${enabled}, message="${message}"`);

    const success = await SystemSettingsService.updateMaintenanceStatus({ enabled, message: message || '' });
    
    if (success) {
      console.log('✅ [Maintenance] Status successfully committed to database');
      await AuditService.logAdminAction(req.user!.user_id, 'MAINTENANCE_TOGGLE', 'system_config', {
        enabled,
        message: message || 'No message provided'
      });
      res.json({ success: true, message: 'Maintenance status updated' });
    } else {
      console.error('❌ [Maintenance] Service failed to update database');
      res.status(500).json({ error: 'Failed to update maintenance status' });
    }
  } catch (error: any) {
    console.error('❌ [Maintenance] POST Error:', error);
    res.status(500).json({ error: 'Operation failed' });
  }
});

/**
 * GET /api/admin/auth-activity
 * Recent registrations, logins, booking cancellations, and no-shows for the admin bell.
 */
router.get('/auth-activity', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 50);

    const { data, error } = await supabase
      .from('system_logs')
      .select('*')
      .in('action_type', ['ACCOUNT_REGISTERED', 'LOGIN_SUCCESS', 'BOOKING_CANCELLED', 'BOOKING_NO_SHOW'])
      .order('created_at', { ascending: false })
      .limit(limit * 2);

    if (error) throw error;

    const logs = (data || []).filter((l: any) => {
      if (l.action_type === 'ACCOUNT_REGISTERED' || l.action_type === 'LOGIN_SUCCESS') {
        return l.actor_role === 'customer' || l.actor_role === 'owner';
      }
      return true;
    }).slice(0, limit);

    const actorIds = Array.from(new Set(logs.map((l: any) => l.actor_id).filter((id: any) => typeof id === 'string' && id.length > 20)));
    const shopIds = Array.from(new Set(logs.map((l: any) => l.details?.shop_id).filter(Boolean)));
    const emailByUser = new Map<string, string>();
    const nameByUser = new Map<string, string>();
    const shopNameById = new Map<string, string>();

    if (actorIds.length > 0) {
      const [usersRes, custRes, ownerRes] = await Promise.all([
        Promise.resolve(supabase.from('users').select('user_id, email').in('user_id', actorIds)),
        Promise.resolve(supabase.from('customer_profile').select('user_id, full_name').in('user_id', actorIds)),
        Promise.resolve(supabase.from('owner_profile').select('user_id, full_name').in('user_id', actorIds)),
      ]);
      for (const u of usersRes.data || []) emailByUser.set(u.user_id, u.email);
      for (const p of [...(custRes.data || []), ...(ownerRes.data || [])]) {
        if (p.full_name && !nameByUser.has(p.user_id)) nameByUser.set(p.user_id, p.full_name);
      }
    }
    if (shopIds.length > 0) {
      const shopsRes = await Promise.resolve(
        supabase.from('shop_profiles').select('shop_id, shop_name').in('shop_id', shopIds)
      );
      for (const s of shopsRes?.data || []) shopNameById.set(s.shop_id, s.shop_name);
    }

    const events = logs.map((l: any) => {
      const details = l.details && typeof l.details === 'object' ? l.details : {};
      const email = (l.actor_id && emailByUser.get(l.actor_id)) || details.email || null;
      const name = (l.actor_id && nameByUser.get(l.actor_id)) || details.customer_name || null;
      return {
        log_id: l.log_id,
        action_type: l.action_type,
        role: l.actor_role,
        email,
        name,
        method: details.method || null,
        shop_name: (details.shop_id && shopNameById.get(details.shop_id)) || details.shop_name || null,
        created_at: l.created_at,
      };
    });

    res.json({ success: true, events });
  } catch (error: any) {
    console.error('Admin auth-activity error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch auth activity' });
  }
});

/**
 * GET /api/admin/logs
 * Fetch system audit logs with rich filters and resolved actor names.
 *
 * Query params (all optional):
 *   limit, offset            pagination
 *   action_type              exact match
 *   severity                 'info' | 'warning' | 'critical'
 *   actor_role               'admin' | 'owner' | 'customer' | 'system'
 *   date_from, date_to       ISO date strings
 *   q                        substring against action_type
 */
router.get('/logs', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');

    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const action_type = typeof req.query.action_type === 'string' ? req.query.action_type : undefined;
    const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
    const actor_role = typeof req.query.actor_role === 'string' ? req.query.actor_role : undefined;
    const date_from = typeof req.query.date_from === 'string' ? req.query.date_from : undefined;
    const date_to = typeof req.query.date_to === 'string' ? req.query.date_to : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    let query = supabase
      .from('system_logs')
      .select('*', { count: 'exact' });

    if (action_type) query = query.eq('action_type', action_type);
    if (severity) query = query.eq('severity', severity);
    if (actor_role) query = query.eq('actor_role', actor_role);
    if (date_from) query = query.gte('created_at', date_from);
    if (date_to) query = query.lte('created_at', date_to);
    if (q) query = query.ilike('action_type', `%${q}%`);

    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;

    const logs = data || [];

    // Resolve actor display names (one parallel batch)
    const actorIds = Array.from(new Set(logs.map(l => l.actor_id).filter(Boolean)));
    const actorMap = new Map<string, { name: string; email: string | null }>();

    if (actorIds.length > 0) {
      const [usersRes, custRes, ownerRes, adminRes] = await Promise.all([
        supabase.from('users').select('user_id, email').in('user_id', actorIds),
        supabase.from('customer_profile').select('user_id, full_name').in('user_id', actorIds),
        supabase.from('owner_profile').select('user_id, full_name').in('user_id', actorIds),
        supabase.from('admin_profile').select('user_id, full_name').in('user_id', actorIds),
      ]);

      const emailByUser = new Map<string, string>();
      for (const u of usersRes.data || []) emailByUser.set(u.user_id, u.email);

      const nameByUser = new Map<string, string>();
      for (const p of [...(custRes.data || []), ...(ownerRes.data || []), ...(adminRes.data || [])]) {
        if (p.full_name && !nameByUser.has(p.user_id)) nameByUser.set(p.user_id, p.full_name);
      }

      for (const id of actorIds) {
        actorMap.set(id, {
          name: nameByUser.get(id) || 'Unknown',
          email: emailByUser.get(id) || null,
        });
      }
    }

    const enriched = logs.map(l => ({
      ...l,
      actor_name: l.actor_id ? actorMap.get(l.actor_id)?.name ?? null : null,
      actor_email: l.actor_id ? actorMap.get(l.actor_id)?.email ?? null : null,
    }));

    res.json({
      success: true,
      data: enriched,
      total: count || 0,
      limit,
      offset,
    });
  } catch (error: any) {
    console.error('Admin fetch logs error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch logs' });
  }
});

/**
 * GET /api/admin/logs/stats
 * Lightweight aggregates for the System Logs dashboard header.
 * Returns severity counts (24h + 7d), top action types, distinct action_types
 * for the filter dropdown, and totals.
 */
router.get('/logs/stats', authMiddleware, roleMiddleware(['admin']), async (_req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const now = new Date();
    const day = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const week = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [recent, weekly, allTimeTotalRes] = await Promise.all([
      supabase
        .from('system_logs')
        .select('severity, action_type')
        .gte('created_at', day),
      supabase
        .from('system_logs')
        .select('severity')
        .gte('created_at', week),
      supabase.from('system_logs').select('action_type', { count: 'exact', head: true }),
    ]);

    const recentRows = recent.data || [];
    const weeklyRows = weekly.data || [];

    const last24h = {
      total: recentRows.length,
      info: recentRows.filter(r => r.severity === 'info').length,
      warning: recentRows.filter(r => r.severity === 'warning').length,
      critical: recentRows.filter(r => r.severity === 'critical').length,
    };

    const last7d = {
      total: weeklyRows.length,
      info: weeklyRows.filter(r => r.severity === 'info').length,
      warning: weeklyRows.filter(r => r.severity === 'warning').length,
      critical: weeklyRows.filter(r => r.severity === 'critical').length,
    };

    const counts = new Map<string, number>();
    for (const row of recentRows) {
      counts.set(row.action_type, (counts.get(row.action_type) || 0) + 1);
    }
    const topActions = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([action_type, count]) => ({ action_type, count }));

    // Distinct action_types for filter dropdown (last 30 days, capped 1000 rows)
    const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: distinctRows } = await supabase
      .from('system_logs')
      .select('action_type')
      .gte('created_at', since)
      .limit(1000);
    const actionTypes = Array.from(new Set((distinctRows || []).map(r => r.action_type).filter(Boolean))).sort();

    res.json({
      success: true,
      stats: {
        last24h,
        last7d,
        topActions,
        actionTypes,
        total: allTimeTotalRes.count || 0,
      },
    });
  } catch (error: any) {
    console.error('Admin logs stats error:', error);
    res.status(500).json({ error: error.message || 'Failed to load log stats' });
  }
});

/* ──────────────────────────────────────────────────────────────────────────
 * ADMIN ACCOUNT & SETTINGS HUB
 * The endpoints below back the admin "Settings" page.
 * ────────────────────────────────────────────────────────────────────────*/

/**
 * GET /api/admin/profile/overview
 * Returns the signed-in admin's profile, last login, active session count,
 * and a snapshot of platform totals to render in the Settings hub.
 */
router.get('/profile/overview', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const userId = req.user!.user_id;

    const [userRes, profileRes, sessionRes, lastLoginRes, totalsUsers, totalsShops, totalsAppts, maintenance] = await Promise.all([
      supabase
        .from('users')
        .select('user_id, email, role, is_email_verified, is_active, created_at, updated_at, password_hash, google_id')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('admin_profile')
        .select('admin_id, full_name, date_assigned')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('refresh_tokens')
        .select('refresh_token_id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString()),
      supabase
        .from('system_logs')
        .select('created_at, ip_address, details')
        .eq('actor_id', userId)
        .eq('action_type', 'LOGIN_SUCCESS')
        .order('created_at', { ascending: false })
        .limit(1),
      supabase.from('users').select('user_id', { count: 'exact', head: true }),
      supabase.from('shop_profiles').select('shop_id', { count: 'exact', head: true }),
      supabase.from('appointments').select('appointment_id', { count: 'exact', head: true }),
      SystemSettingsService.getMaintenanceStatus().catch(() => ({ enabled: false, message: '' })),
    ]);

    if (userRes.error) throw userRes.error;
    if (profileRes.error) throw profileRes.error;
    if (sessionRes.error && !isMissingTableError(sessionRes.error, 'refresh_tokens')) {
      throw sessionRes.error;
    }
    if (lastLoginRes.error) throw lastLoginRes.error;
    if (totalsUsers.error) throw totalsUsers.error;
    if (totalsShops.error) throw totalsShops.error;
    if (totalsAppts.error) throw totalsAppts.error;

    const user = userRes.data;
    if (!user) return res.status(404).json({ error: 'Admin user not found' });

    const lastLogin = (lastLoginRes.data || [])[0] || null;

    res.json({
      success: true,
      profile: {
        user_id: user.user_id,
        email: user.email,
        role: user.role,
        is_email_verified: !!user.is_email_verified,
        is_active: !!user.is_active,
        created_at: user.created_at,
        full_name: profileRes.data?.full_name || null,
        admin_id: profileRes.data?.admin_id || null,
        date_assigned: profileRes.data?.date_assigned || null,
        has_password: !!user.password_hash,
        has_google: !!user.google_id,
      },
      security: {
        active_sessions: isMissingTableError(sessionRes.error, 'refresh_tokens')
          ? 0
          : (sessionRes.count || 0),
        sessions_available: !isMissingTableError(sessionRes.error, 'refresh_tokens'),
        last_login_at: lastLogin?.created_at || null,
        last_login_ip: lastLogin?.ip_address || null,
      },
      platform: {
        total_users: totalsUsers.count || 0,
        total_shops: totalsShops.count || 0,
        total_appointments: totalsAppts.count || 0,
      },
      maintenance,
    });
  } catch (error: any) {
    console.error('Admin profile overview error:', error);
    res.status(500).json({ error: error.message || 'Failed to load profile overview' });
  }
});

/**
 * PATCH /api/admin/profile
 * Update the admin's display (full_name).
 */
router.patch('/profile', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const userId = req.user!.user_id;
    const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
    if (!fullName || fullName.length < 2 || fullName.length > 80) {
      return res.status(400).json({ error: 'Full name must be 2–80 characters' });
    }

    const { data: existingProfile } = await supabase
      .from('admin_profile')
      .select('admin_id')
      .eq('user_id', userId)
      .maybeSingle();

    if (existingProfile) {
      const { error } = await supabase
        .from('admin_profile')
        .update({ full_name: fullName })
        .eq('admin_id', existingProfile.admin_id);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('admin_profile')
        .insert([{ user_id: userId, full_name: fullName, date_assigned: new Date().toISOString() }]);
      if (error) throw error;
    }

    void AuditService.logAdminAction(userId, 'ADMIN_PROFILE_UPDATED', userId, { full_name: fullName });

    res.json({ success: true, full_name: fullName });
  } catch (error: any) {
    console.error('Admin profile update error:', error);
    res.status(500).json({ error: error.message || 'Failed to update profile' });
  }
});

/**
 * POST /api/admin/profile/password
 * Change the admin's own password. Requires the current password and revokes
 * all other refresh tokens for safety.
 */
router.post('/profile/password', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const userId = req.user!.user_id;
    const { current_password, new_password, confirm_password } = req.body || {};

    if (!current_password || !new_password || !confirm_password) {
      return res.status(400).json({ error: 'All password fields are required' });
    }
    if (new_password !== confirm_password) {
      return res.status(400).json({ error: 'New password and confirmation do not match' });
    }
    const validation = validatePassword(new_password);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error || 'Password does not meet requirements' });
    }

    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('password_hash')
      .eq('user_id', userId)
      .maybeSingle();
    if (userErr) throw userErr;
    if (!user || !user.password_hash) {
      return res.status(400).json({ error: 'Account does not have a password set' });
    }

    const ok = await verifyPassword(current_password, user.password_hash);
    if (!ok) {
      void AuditService.log({
        action_type: 'PASSWORD_CHANGE_FAILED',
        actor_id: userId,
        actor_role: 'admin',
        details: { reason: 'wrong_current_password' },
        severity: 'warning',
      });
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const newHash = await hashPassword(new_password);
    const { error: updateErr } = await supabase
      .from('users')
      .update({ password_hash: newHash, updated_at: new Date().toISOString() })
      .eq('user_id', userId);
    if (updateErr) throw updateErr;

    // Revoke all refresh tokens for this admin (forces re-login on other devices).
    const { error: revokeErr } = await supabase
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('revoked_at', null);
    if (revokeErr && !isMissingTableError(revokeErr, 'refresh_tokens')) throw revokeErr;

    void AuditService.log({
      action_type: 'PASSWORD_CHANGED',
      actor_id: userId,
      actor_role: 'admin',
      details: { reason: 'self_service' },
      severity: 'critical',
    });

    res.json({ success: true });
  } catch (error: any) {
    console.error('Admin password change error:', error);
    res.status(500).json({ error: error.message || 'Failed to change password' });
  }
});

/**
 * POST /api/admin/profile/sign-out-others
 * Revokes all refresh tokens for the current admin to terminate other
 * active sessions. Current Bearer token (access token) keeps working until
 * it naturally expires.
 */
router.post('/profile/sign-out-others', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const userId = req.user!.user_id;

    const { data: activeRows, error: listErr } = await supabase
      .from('refresh_tokens')
      .select('refresh_token_id')
      .eq('user_id', userId)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString());

    if (listErr) {
      if (isMissingTableError(listErr, 'refresh_tokens')) {
        return res.status(503).json({
          error:
            'Session management is not set up yet. Run packages/backend/sql/add_refresh_tokens.sql in Supabase, then reload the schema.',
        });
      }
      throw listErr;
    }

    const rows = activeRows ?? [];
    if (rows.length <= 1) {
      return res.json({ success: true, revoked: 0, message: 'No other sessions were active.' });
    }

    const revokeIds = rows.map((r) => r.refresh_token_id);

    const { error } = await supabase
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .in('refresh_token_id', revokeIds);

    if (error) throw error;

    void AuditService.logAdminAction(userId, 'ADMIN_SESSIONS_REVOKED', userId, {
      reason: 'self_service_sign_out_others',
      revoked: revokeIds.length,
    });

    res.json({ success: true, revoked: revokeIds.length });
  } catch (error: any) {
    console.error('Admin revoke sessions error:', error);
    res.status(500).json({ error: error.message || 'Failed to revoke sessions' });
  }
});

function embedOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * GET /api/admin/bookings
 * Platform-wide booking / walk-in log for admins.
 *
 * Query: limit, offset, status, shop_id, source (appointment|walkin),
 *        date_from, date_to, q (customer or shop name)
 */
router.get('/bookings', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');

    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const shop_id = typeof req.query.shop_id === 'string' ? req.query.shop_id.trim() : '';
    const source = typeof req.query.source === 'string' && req.query.source === 'walkin'
      ? 'walkin'
      : 'appointment';
    const date_from = typeof req.query.date_from === 'string' ? req.query.date_from : '';
    const date_to = typeof req.query.date_to === 'string' ? req.query.date_to : '';
    const q = typeof req.query.q === 'string'
      ? req.query.q.trim().replace(/[%_,.()]/g, ' ').trim()
      : '';

    if (source === 'walkin') {
      let query = supabase
        .from('walk_ins')
        .select(`
          walkin_id,
          shop_id,
          service_id,
          customer_name,
          customer_contact,
          plate_number,
          vehicle_type,
          entry_datetime,
          status,
          notes,
          shop_profiles ( shop_id, shop_name, shop_address ),
          services ( service_id, service_name, price )
        `, { count: 'exact' });

      if (status) query = query.eq('status', status);
      if (shop_id) query = query.eq('shop_id', shop_id);
      if (date_from) query = query.gte('entry_datetime', date_from);
      if (date_to) query = query.lte('entry_datetime', date_to);
      if (q) {
        const { data: shops } = await supabase
          .from('shop_profiles')
          .select('shop_id')
          .ilike('shop_name', `%${q}%`)
          .limit(50);
        const shopIds = (shops || []).map((s: { shop_id: string }) => s.shop_id);
        if (shopIds.length > 0) {
          query = query.or(`customer_name.ilike.%${q}%,shop_id.in.(${shopIds.join(',')})`);
        } else {
          query = query.ilike('customer_name', `%${q}%`);
        }
      }

      const { data, count, error } = await query
        .order('entry_datetime', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const rows = (data || []).map((row: any) => {
        const shop = embedOne(row.shop_profiles);
        const service = embedOne(row.services);
        return {
          id: row.walkin_id,
          source: 'walkin' as const,
          customer_name: row.customer_name || 'Walk-in',
          customer_contact: row.customer_contact || null,
          shop_id: row.shop_id,
          shop_name: shop?.shop_name || 'Unknown shop',
          shop_address: shop?.shop_address || null,
          service_name: service?.service_name || null,
          service_price: service?.price ?? null,
          status: row.status,
          scheduled_at: row.entry_datetime,
          created_at: row.entry_datetime,
          payment_method: null,
          points_to_redeem: 0,
          plate_number: row.plate_number || null,
          vehicle_type: row.vehicle_type || null,
        };
      });

      return res.json({ success: true, data: rows, total: count || 0, limit, offset, source });
    }

    let query = supabase
      .from('appointments')
      .select(`
        appointment_id,
        customer_id,
        shop_id,
        service_id,
        status,
        scheduled_datetime,
        payment_method,
        points_spent,
        points_to_redeem,
        notes,
        plate_number,
        vehicle_type,
        created_at,
        updated_at,
        customer_profile ( customer_id, full_name, contact_number ),
        shop_profiles ( shop_id, shop_name, shop_address ),
        services ( service_id, service_name, price )
      `, { count: 'exact' });

    if (status) query = query.eq('status', status);
    if (shop_id) query = query.eq('shop_id', shop_id);
    if (date_from) query = query.gte('scheduled_datetime', date_from);
    if (date_to) query = query.lte('scheduled_datetime', date_to);

    if (q) {
      const [custRes, shopRes] = await Promise.all([
        supabase.from('customer_profile').select('customer_id').ilike('full_name', `%${q}%`).limit(50),
        supabase.from('shop_profiles').select('shop_id').ilike('shop_name', `%${q}%`).limit(50),
      ]);
      const customerIds = (custRes.data || []).map((c: { customer_id: string }) => c.customer_id);
      const shopIds = (shopRes.data || []).map((s: { shop_id: string }) => s.shop_id);
      const ors: string[] = [];
      if (customerIds.length) ors.push(`customer_id.in.(${customerIds.join(',')})`);
      if (shopIds.length) ors.push(`shop_id.in.(${shopIds.join(',')})`);
      if (ors.length === 0) {
        return res.json({ success: true, data: [], total: 0, limit, offset, source });
      }
      query = query.or(ors.join(','));
    }

    const { data, count, error } = await query
      .order('scheduled_datetime', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;

    const rows = (data || []).map((row: any) => {
      const customer = embedOne(row.customer_profile);
      const shop = embedOne(row.shop_profiles);
      const service = embedOne(row.services);
      const enriched = enrichAppointmentWithMultiServices(row);
      const servicesList = Array.isArray(enriched.services_list) ? enriched.services_list : [];
      const totalPrice =
        typeof enriched.multi_service_total_price === 'number' && enriched.multi_service_total_price > 0
          ? enriched.multi_service_total_price
          : (service?.price ?? null);
      return {
        id: row.appointment_id,
        source: 'appointment' as const,
        customer_name: customer?.full_name || 'Customer',
        customer_contact: customer?.contact_number || null,
        shop_id: row.shop_id,
        shop_name: shop?.shop_name || 'Unknown shop',
        shop_address: shop?.shop_address || null,
        service_name: service?.service_name || null,
        service_price: totalPrice,
        services_list: servicesList,
        multi_service_total_price: enriched.multi_service_total_price ?? null,
        multi_service_total_duration: enriched.multi_service_total_duration ?? null,
        status: row.status,
        scheduled_at: row.scheduled_datetime,
        created_at: row.created_at,
        payment_method: row.payment_method || null,
        points_to_redeem: row.points_to_redeem ?? 0,
        plate_number: row.plate_number || null,
        vehicle_type: row.vehicle_type || null,
      };
    });

    res.json({ success: true, data: rows, total: count || 0, limit, offset, source });
  } catch (error: any) {
    console.error('Admin fetch bookings error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch bookings' });
  }
});

/**
 * GET /api/admin/bookings/stats
 */
router.get('/bookings/stats', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const source = typeof req.query.source === 'string' && req.query.source === 'walkin'
      ? 'walkin'
      : 'appointment';
    const table = source === 'walkin' ? 'walk_ins' : 'appointments';
    const timeCol = source === 'walkin' ? 'entry_datetime' : 'created_at';
    const now = new Date();
    const day = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const week = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const statuses = source === 'walkin'
      ? ['waiting', 'in_progress', 'completed', 'no_show']
      : ['booked', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'];

    const [recentRes, weekCountRes, shopsRes, ...statusCounts] = await Promise.all([
      supabase.from(table).select('status').gte(timeCol, day),
      supabase.from(table).select('*', { count: 'exact', head: true }).gte(timeCol, week),
      supabase.from('shop_profiles').select('shop_id, shop_name').order('shop_name'),
      ...statuses.map((s) =>
        supabase.from(table).select('*', { count: 'exact', head: true }).eq('status', s)
      ),
    ]);

    if (recentRes.error) throw recentRes.error;

    const last24h: Record<string, number> = { total: (recentRes.data || []).length };
    for (const s of statuses) last24h[s] = 0;
    for (const row of recentRes.data || []) {
      if (row.status && last24h[row.status] !== undefined) last24h[row.status] += 1;
    }

    const byStatus: Record<string, number> = {};
    statuses.forEach((s, i) => {
      byStatus[s] = statusCounts[i]?.count || 0;
    });

    res.json({
      success: true,
      stats: {
        last24h,
        last7d: weekCountRes.count || 0,
        byStatus,
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        shops: (shopsRes.data || []).map((s: { shop_id: string; shop_name: string }) => ({
          shop_id: s.shop_id,
          shop_name: s.shop_name,
        })),
      },
    });
  } catch (error: any) {
    console.error('Admin booking stats error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch booking stats' });
  }
});

/**
 * GET /api/admin/shops
 * Returns all active shops with their profile details and service catalogs for Admin Review
 */
router.get('/shops', authMiddleware, roleMiddleware(['admin']), async (_req: Request, res: Response) => {
  try {
    const { data: shops, error: shopsErr } = await supabase
      .from('shop_profiles')
      .select('shop_id, shop_name, shop_address, contact_number, rules_description, created_at')
      .order('shop_name', { ascending: true });

    if (shopsErr) throw shopsErr;

    const shopIds = (shops || []).map((s: any) => s.shop_id);
    const { data: allServices, error: servErr } = await supabase
      .from('services')
      .select('*')
      .in('shop_id', shopIds.length > 0 ? shopIds : ['00000000-0000-0000-0000-000000000000'])
      .order('service_name', { ascending: true });

    if (servErr) throw servErr;

    const servicesByShop = new Map<string, any[]>();
    for (const svc of (allServices || [])) {
      const list = servicesByShop.get(svc.shop_id) || [];
      list.push(parseServiceCatalog(svc));
      servicesByShop.set(svc.shop_id, list);
    }

    const payload = (shops || []).map((s: any) => ({
      ...s,
      services: servicesByShop.get(s.shop_id) || [],
    }));

    res.json({ success: true, shops: payload });
  } catch (error: any) {
    console.error('Admin get shops error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch shops' });
  }
});

/**
 * GET /api/admin/shops/:shop_id/services
 * Returns service catalog with vehicle size categories and inclusions for a specific shop
 */
router.get('/shops/:shop_id/services', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { shop_id } = req.params;
    const { data: services, error } = await supabase
      .from('services')
      .select('*')
      .eq('shop_id', shop_id)
      .order('service_name', { ascending: true });

    if (error) throw error;

    res.json({
      success: true,
      shop_id,
      services: (services || []).map(parseServiceCatalog),
    });
  } catch (error: any) {
    console.error('Admin get shop services error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch shop services' });
  }
});

export default router;
