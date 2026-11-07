import express, { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import supabase from '../config/supabase';
import { MAX_PHOTO_UPLOAD_BYTES } from '../config/env';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import {
  OwnerDocumentUploadSchema,
  OwnerProfileSchema,
  ShopRegistrationSchema,
  UpdateShopLocationSchema,
} from '../validators/schemas';
import { AuditService } from '../services/audit';
import { notifyAllAdmins } from './notifications';
import {
  extensionForMime,
  parseBase64Image,
  uploadToDocumentsBucket,
} from '../utils/image-storage';
import {
  isOwnerShopLocationAllowed,
  OWNER_SHOP_GEOFENCE_ERROR,
} from '../utils/shop-geofence';
import { getUnchangedReturnResubmitError } from '../utils/returned-registration-changes';
import { getOwnerRejectionHistory } from '../utils/rejection-history';

const router = Router();
const documentUploadParser = express.json({ limit: '28mb' });

router.use(authMiddleware, roleMiddleware(['owner']));

const isValidCoordinate = (value: any, min: number, max: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max;
};

const isValidUrl = (url: any) => {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const normalizeContactNumber = (contactNumber: string) => contactNumber.trim();

/**
 * POST /api/owners/upload-document
 * Upload registration documents via service role (PWA/mobile cannot use anon storage).
 */
router.post(
  '/upload-document',
  documentUploadParser,
  validateRequest(OwnerDocumentUploadSchema),
  async (req: Request, res: Response) => {
    try {
      const user_id = req.user?.user_id;
      if (!user_id) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { image_data, content_type, folder, shop_id } = req.body;
      const buffer = parseBase64Image(image_data);

      if (buffer.length > MAX_PHOTO_UPLOAD_BYTES) {
        return res.status(400).json({
          error: `Image exceeds maximum size (${MAX_PHOTO_UPLOAD_BYTES / (1024 * 1024)} MB)`,
        });
      }

      const ext = extensionForMime(content_type);
      let objectPath: string;

      if (folder === 'shop_gallery') {
        const { data: ownerProfile } = await supabase
          .from('owner_profile')
          .select('owner_id')
          .eq('user_id', user_id)
          .maybeSingle();

        if (!ownerProfile) {
          return res.status(404).json({ error: 'Owner profile not found' });
        }

        const { data: shopRow } = await supabase
          .from('shop_profiles')
          .select('shop_id, business_id')
          .eq('shop_id', shop_id)
          .maybeSingle();

        if (!shopRow) {
          return res.status(404).json({ error: 'Shop not found' });
        }

        const { data: business } = await supabase
          .from('approved_business_records')
          .select('owner_id')
          .eq('business_id', shopRow.business_id)
          .maybeSingle();

        if (!business || business.owner_id !== ownerProfile.owner_id) {
          return res.status(403).json({ error: 'You do not own this shop' });
        }

        objectPath = `shop_gallery/${shop_id}/${randomUUID()}.${ext}`;
      } else {
        objectPath = `${folder}/${user_id}/${randomUUID()}.${ext}`;
      }

      const publicUrl = await uploadToDocumentsBucket(objectPath, buffer, content_type);

      res.json({
        success: true,
        document_url: publicUrl,
      });
    } catch (error: any) {
      console.error('Owner document upload error:', error);
      res.status(500).json({ error: error.message || 'Failed to upload document' });
    }
  },
);

/**
 * POST /api/owners/profile
 * Create or update owner profile
 */
router.post('/profile', validateRequest(OwnerProfileSchema), async (req: Request, res: Response) => {
  try {
    const { full_name, phone, contact_number } = req.body;
    const user_id = req.user?.user_id;
    const normalizedContactNumber = contact_number ?? phone;

    if (!user_id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (!full_name) {
      return res.status(400).json({ error: 'Full name is required' });
    }

    // Check if profile exists
    const { data: existingProfile } = await supabase
      .from('owner_profile')
      .select('*')
      .eq('user_id', user_id)
      .maybeSingle();

    let result;
    if (existingProfile) {
      // Update
      result = await supabase
        .from('owner_profile')
        .update({
          full_name,
          contact_number: normalizedContactNumber,
        })
        .eq('user_id', user_id)
        .select()
        .single();
    } else {
      // Create
      result = await supabase
        .from('owner_profile')
        .insert([
          {
            user_id,
            full_name,
            contact_number: normalizedContactNumber,
            registration_status: 'pending'
          },
        ])
        .select()
        .single();
    }

    if (result.error) {
      console.error('Supabase error:', result.error);
      throw result.error;
    }

    res.status(existingProfile ? 200 : 201).json(result.data);
  } catch (error: any) {
    console.error('Owner profile creation error:', error);
    res.status(400).json({ message: error.message || 'Profile creation failed' });
  }
});

/**
 * POST /api/owners/shop-registration
 * Create (or refresh) owner shop registration for admin approval
 */
router.post('/shop-registration', validateRequest(ShopRegistrationSchema), async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;
    const role = req.user?.role;
    const {
      shop_name,
      shop_address,
      latitude,
      longitude,
      contact_number,
      phone,
      queue_capacity,
      business_permit_url,
      personal_id_type,
      personal_id_front_url,
      personal_id_back_url,
      shop_photo_url,
    } = req.body;

    const normalizedContact = contact_number ?? phone ?? '';

    if (!business_permit_url || !personal_id_front_url || !personal_id_back_url) {
      return res.status(400).json({ error: 'Missing required document URLs (Business Permit, ID Front, ID Back)' });
    }

    if (!isValidUrl(business_permit_url) || !isValidUrl(personal_id_front_url) || !isValidUrl(personal_id_back_url)) {
      return res.status(400).json({ error: 'Invalid document URLs provided. Must be valid HTTP/HTTPS URLs.' });
    }

    // Diagnostics for shop registration
    console.log(`[Diagnostic] Processing shop registration for user ${user_id}`);
    console.log(`[Diagnostic] shop_name: ${shop_name}, queue_capacity: ${queue_capacity || 'NOT PROVIDED'}`);

    if (queue_capacity !== undefined && (isNaN(Number(queue_capacity)) || Number(queue_capacity) <= 0)) {
      return res.status(400).json({ error: 'queue_capacity must be a positive number' });
    }

    if (role !== 'owner') {
      return res.status(403).json({ error: 'Only owners can register shops' });
    }

    if (!isValidCoordinate(latitude, -90, 90) || !isValidCoordinate(longitude, -180, 180)) {
      return res.status(400).json({ error: 'Invalid latitude or longitude' });
    }

    if (!isOwnerShopLocationAllowed(Number(latitude), Number(longitude))) {
      return res.status(400).json({ error: OWNER_SHOP_GEOFENCE_ERROR });
    }

    const { data: ownerProfile, error: ownerProfileError } = await supabase
      .from('owner_profile')
      .select('owner_id, registration_status')
      .eq('user_id', user_id)
      .maybeSingle();

    if (ownerProfileError) {
      throw ownerProfileError;
    }

    if (!ownerProfile) {
      return res.status(404).json({ error: 'Owner profile not found. Complete owner setup first.' });
    }

    // Maximum 3 rejections allowed before permanent lockout
    const rejectionSummary = await getOwnerRejectionHistory(ownerProfile.owner_id);
    const MAX_REGISTRATION_REJECTIONS = 3;
    if (rejectionSummary.rejection_count >= MAX_REGISTRATION_REJECTIONS) {
      return res.status(403).json({
        error: `This shop registration was rejected ${rejectionSummary.rejection_count} times and cannot be edited or resubmitted (maximum of ${MAX_REGISTRATION_REJECTIONS} rejections reached).`,
        code: 'max_rejections_exceeded',
        rejection_count: rejectionSummary.rejection_count,
        max_rejections: MAX_REGISTRATION_REJECTIONS,
        can_resubmit: false,
      });
    }

    // If the owner previously had a rejected registration, that record is locked as historical.
    // They are permitted to submit a new application, which creates a separate pending registration
    // and preserves their prior rejection history.

    const { data: pendingRows, error: pendingFetchError } = await supabase
      .from('pending_shop_registrations')
      .select('*')
      .eq('owner_id', ownerProfile.owner_id)
      .in('status', ['pending', 'under_review'])
      .order('submission_date', { ascending: false })
      .limit(1);

    if (pendingFetchError) {
      throw pendingFetchError;
    }

    const existingPending = pendingRows?.[0];

    let pendingRegistration: any = null;
    if (existingPending) {
      const nextSnapshot = {
        shop_name: String(shop_name).trim(),
        shop_address: String(shop_address).trim(),
        latitude: Number(latitude),
        longitude: Number(longitude),
        contact_number: normalizedContact,
        business_permit_url,
        personal_id_type,
        personal_id_front_url,
        personal_id_back_url,
        shop_photo_url: shop_photo_url || null,
      };

      // After admin "return", owner must change the flagged details before resubmit.
      if (existingPending.status === 'under_review') {
        const unchangedError = getUnchangedReturnResubmitError(
          existingPending.review_notes,
          existingPending,
          nextSnapshot,
        );
        if (unchangedError) {
          return res.status(400).json({
            error: unchangedError,
            code: 'unchanged_return_resubmit',
          });
        }
      }

      const { data, error: updateError } = await supabase
        .from('pending_shop_registrations')
        .update({
          ...nextSnapshot,
          status: 'pending',
          review_notes: null,
        })
        .eq('pending_id', existingPending.pending_id)
        .select()
        .single();

      if (updateError) {
        throw updateError;
      }
      pendingRegistration = data;
    } else {
      const { data, error: insertError } = await supabase
        .from('pending_shop_registrations')
        .insert([
          {
            owner_id: ownerProfile.owner_id,
            shop_name: String(shop_name).trim(),
            shop_address: String(shop_address).trim(),
            latitude: Number(latitude),
            longitude: Number(longitude),
            contact_number: normalizedContact,
            business_permit_url: business_permit_url,
            personal_id_type: personal_id_type,
            personal_id_front_url: personal_id_front_url,
            personal_id_back_url: personal_id_back_url,
            shop_photo_url: shop_photo_url || null,
            status: 'pending',
          },
        ])
        .select()
        .single();

      if (insertError) {
        throw insertError;
      }
      pendingRegistration = data;
    }

    // Owner account remains pending until admin approval.
    await supabase
      .from('owner_profile')
      .update({ registration_status: 'pending' })
      .eq('owner_id', ownerProfile.owner_id);

    void AuditService.log({
      action_type: 'SHOP_REGISTRATION_SUBMITTED',
      actor_id: req.user!.user_id,
      actor_role: 'owner',
      target_id: pendingRegistration?.pending_id ?? null,
      target_type: 'pending_shop_registrations',
      details: {
        shop_name: pendingRegistration?.shop_name,
        shop_address: pendingRegistration?.shop_address,
        was_resubmission: !!existingPending,
      },
      severity: 'info',
    });

    const shopLabel = pendingRegistration?.shop_name || 'A car wash shop';
    const { data: ownerForNotify } = await supabase
      .from('owner_profile')
      .select('full_name')
      .eq('owner_id', ownerProfile.owner_id)
      .maybeSingle();
    const ownerLabel = ownerForNotify?.full_name?.trim() || 'An owner';
    void notifyAllAdmins(
      'Shop approval request',
      `${ownerLabel} requested approval for “${shopLabel}”. Review it in Carwash Shops.`,
      'system'
    );

    res.status(existingPending ? 200 : 201).json({
      success: true,
      message: 'Shop registration submitted for admin approval',
      pending_registration: pendingRegistration,
      next_step: 'pending-approval',
    });
  } catch (error: any) {
    console.error('Shop registration error:', error);
    res.status(500).json({ error: error.message || 'Failed to submit shop registration' });
  }
});

/**
 * GET /api/owners/shop-registration
 * Get latest owner shop registration status
 */
router.get('/shop-registration', async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;
    if (!user_id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { data: ownerProfile, error: ownerProfileError } = await supabase
      .from('owner_profile')
      .select('owner_id, registration_status')
      .eq('user_id', user_id)
      .maybeSingle();

    if (ownerProfileError) {
      throw ownerProfileError;
    }

    if (!ownerProfile) {
      return res.status(404).json({ error: 'Owner profile not found' });
    }

    const { data: latestPending, error: latestPendingError } = await supabase
      .from('pending_shop_registrations')
      .select('*')
      .eq('owner_id', ownerProfile.owner_id)
      .order('submission_date', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestPendingError && latestPendingError.code !== 'PGRST116') {
      throw latestPendingError;
    }

    const rejectionSummary = await getOwnerRejectionHistory(ownerProfile.owner_id);

    res.json({
      owner_registration_status: ownerProfile.registration_status,
      latest_shop_registration: latestPending || null,
      rejection_count: rejectionSummary.rejection_count,
      max_rejections: 3,
      can_resubmit: rejectionSummary.rejection_count < 3,
      remaining_attempts: Math.max(0, 3 - rejectionSummary.rejection_count),
      rejections: rejectionSummary.rejections,
    });
  } catch (error: any) {
    console.error('Get owner shop registration error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch shop registration status' });
  }
});

/**
 * PUT /api/owners/shop-location
 * Keep map data in sync by updating pending registration or approved shop profile.
 */
router.put('/shop-location', validateRequest(UpdateShopLocationSchema), async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;
    const role = req.user?.role;
    const { latitude, longitude } = req.body;

    if (!user_id || !role) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (role !== 'owner') {
      return res.status(403).json({ error: 'Only owners can update shop location' });
    }

    if (!isValidCoordinate(latitude, -90, 90) || !isValidCoordinate(longitude, -180, 180)) {
      return res.status(400).json({ error: 'Invalid latitude or longitude' });
    }

    if (!isOwnerShopLocationAllowed(Number(latitude), Number(longitude))) {
      return res.status(400).json({ error: OWNER_SHOP_GEOFENCE_ERROR });
    }

    const { data: ownerProfile, error: ownerProfileError } = await supabase
      .from('owner_profile')
      .select('owner_id')
      .eq('user_id', user_id)
      .maybeSingle();

    if (ownerProfileError) {
      throw ownerProfileError;
    }

    if (!ownerProfile) {
      return res.status(404).json({ error: 'Owner profile not found' });
    }

    // 1) Pending registrations (before approval) are updated in pending_shop_registrations.
    const { data: pendingRows, error: pendingFetchError } = await supabase
      .from('pending_shop_registrations')
      .select('*')
      .eq('owner_id', ownerProfile.owner_id)
      .in('status', ['pending', 'under_review'])
      .order('submission_date', { ascending: false })
      .limit(1);

    if (pendingFetchError) {
      throw pendingFetchError;
    }

    const pendingRegistration = pendingRows?.[0];
    if (pendingRegistration) {
      const { data, error: updatePendingError } = await supabase
        .from('pending_shop_registrations')
        .update({
          latitude: Number(latitude),
          longitude: Number(longitude),
        })
        .eq('pending_id', pendingRegistration.pending_id)
        .select()
        .single();

      if (updatePendingError) {
        throw updatePendingError;
      }

      void AuditService.logActivity(user_id, 'owner', 'SHOP_LOCATION_UPDATED', {
        targetId: pendingRegistration.pending_id,
        targetType: 'pending_shop_registrations',
        details: { latitude: Number(latitude), longitude: Number(longitude), source: 'pending' },
      });

      return res.json({
        success: true,
        source: 'pending_shop_registrations',
        data,
      });
    }

    // 2) Approved shops are updated in shop_profiles (keeps admin map + user map in sync).
    const { data: latestBusinessRows, error: latestBusinessError } = await supabase
      .from('approved_business_records')
      .select('business_id')
      .eq('owner_id', ownerProfile.owner_id)
      .order('approval_date', { ascending: false })
      .limit(1);

    if (latestBusinessError) {
      throw latestBusinessError;
    }

    const latestBusiness = latestBusinessRows?.[0];
    if (!latestBusiness) {
      return res.status(404).json({ error: 'No pending or approved shop found for this owner' });
    }

    const { data, error: updateShopProfileError } = await supabase
      .from('shop_profiles')
      .update({
        latitude: Number(latitude),
        longitude: Number(longitude),
        updated_at: new Date().toISOString(),
      })
      .eq('business_id', latestBusiness.business_id)
      .select()
      .single();

    if (updateShopProfileError) {
      throw updateShopProfileError;
    }

    void AuditService.logActivity(user_id, 'owner', 'SHOP_LOCATION_UPDATED', {
      targetId: data?.shop_id,
      targetType: 'shop_profiles',
      details: { latitude: Number(latitude), longitude: Number(longitude), source: 'approved' },
    });

    res.json({
      success: true,
      source: 'shop_profiles',
      data,
    });
  } catch (error: any) {
    console.error('Update owner shop location error:', error);
    res.status(500).json({ error: error.message || 'Failed to update shop location' });
  }
});

export default router;
