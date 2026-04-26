import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';

const router = Router();

const getAdminId = async (adminUserId?: string): Promise<string> => {
  if (adminUserId) {
    const { data, error } = await supabase
      .from('admin_profile')
      .select('admin_id')
      .eq('user_id', adminUserId)
      .maybeSingle();

    if (error) {
      throw error;
    }
    if (!data) {
      throw new Error('Admin profile not found for provided user');
    }
    return data.admin_id;
  }

  let { data, error } = await supabase
    .from('admin_profile')
    .select('admin_id')
    .order('date_assigned', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    // Auto-heal missing admin_profile by creating one from the first admin user.
    const { data: adminUser, error: adminUserError } = await supabase
      .from('users')
      .select('user_id, email')
      .eq('role', 'admin')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (adminUserError) {
      throw adminUserError;
    }

    if (!adminUser) {
      throw new Error('No admin user found. Create a users row with role=admin first.');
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
      throw createProfileError;
    }

    data = createdProfile;
  }
  return data.admin_id;
};

/**
 * GET /api/admin/approvals
 * Load pending/under_review shop registrations for approvals page
 */
router.get('/approvals', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const requestedStatus = String(req.query.status || 'pending').trim().toLowerCase();
    const statuses =
      requestedStatus === 'all' ? ['pending', 'under_review', 'approved', 'rejected'] : [requestedStatus];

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

    const approvals = (pendingRows || []).map((pending: any) => {
      const owner = ownersById.get(pending.owner_id);
      const ownerUser = owner ? usersById.get(owner.user_id) : null;

      return {
        pending_id: pending.pending_id,
        status: pending.status,
        review_notes: pending.review_notes,
        submitted_at: pending.submission_date,
        owner: {
          owner_id: owner?.owner_id || null,
          user_id: owner?.user_id || null,
          full_name: owner?.full_name || 'Unknown Owner',
          contact_number: owner?.contact_number || null,
          email: ownerUser?.email || null,
        },
        shop: {
          shop_name: pending.shop_name,
          shop_address: pending.shop_address,
          contact_number: pending.contact_number,
          latitude: pending.latitude,
          longitude: pending.longitude,
          business_permit_url: pending.business_permit_url,
        },
      };
    });

    const pendingCount = approvals.filter((item: any) => item.status === 'pending' || item.status === 'under_review').length;
    const approvedTodayCount = approvals.filter(
      (item: any) =>
        item.status === 'approved' &&
        new Date(item.submitted_at).toDateString() === new Date().toDateString()
    ).length;
    const rejectedCount = approvals.filter((item: any) => item.status === 'rejected').length;

    res.json({
      success: true,
      stats: {
        total_pending: pendingCount,
        approved_today: approvedTodayCount,
        rejected_total: rejectedCount,
      },
      approvals,
    });
  } catch (error: any) {
    console.error('Admin approvals fetch error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch approvals' });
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
      .update({ registration_status: 'approved' })
      .eq('owner_id', pendingRegistration.owner_id);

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

    const { data: pendingRegistration, error: pendingError } = await supabase
      .from('pending_shop_registrations')
      .select('pending_id, owner_id')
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
        status: 'rejected',
        review_notes: review_notes || 'Rejected by admin',
      })
      .eq('pending_id', pendingId);

    await supabase
      .from('owner_profile')
      .update({ registration_status: 'rejected' })
      .eq('owner_id', pendingRegistration.owner_id);

    res.json({
      success: true,
      message: 'Registration rejected',
    });
  } catch (error: any) {
    console.error('Reject registration error:', error);
    res.status(500).json({ error: error.message || 'Failed to reject registration' });
  }
});

/**
 * GET /api/admin/maps/shops
 * Returns pending + approved shops for admin map synchronization view.
 */
router.get('/maps/shops', authMiddleware, roleMiddleware(['admin']), async (_req: Request, res: Response) => {
  try {
    const { data: pendingRows, error: pendingError } = await supabase
      .from('pending_shop_registrations')
      .select('pending_id, owner_id, shop_name, shop_address, latitude, longitude, status, submission_date')
      .in('status', ['pending', 'under_review']);

    if (pendingError) {
      throw pendingError;
    }

    const { data: approvedRows, error: approvedError } = await supabase
      .from('shop_profiles')
      .select('shop_id, business_id, shop_name, shop_address, latitude, longitude, updated_at');

    if (approvedError) {
      throw approvedError;
    }

    res.json({
      success: true,
      pending: pendingRows || [],
      approved: approvedRows || [],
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
    // 1. Total Accounts (Users)
    const { count: totalUsers, error: usersError } = await supabase
      .from('users')
      .select('*', { count: 'exact', head: true });

    if (usersError) throw usersError;

    // 2. Active Nodes (Approved Shop Profiles)
    const { count: activeShops, error: shopsError } = await supabase
      .from('shop_profiles')
      .select('*', { count: 'exact', head: true });

    if (shopsError) throw shopsError;

    // 3. Pending Approvals
    const { count: pendingApprovals, error: pendingError } = await supabase
      .from('pending_shop_registrations')
      .select('*', { count: 'exact', head: true })
      .in('status', ['pending', 'under_review']);

    if (pendingError) throw pendingError;

    // 4. Recent Activity (Latest Users)
    const { data: recentUsers, error: recentError } = await supabase
      .from('users')
      .select('email, created_at, role')
      .order('created_at', { ascending: false })
      .limit(5);

    if (recentError) throw recentError;

    res.json({
      success: true,
      stats: {
        total_users: totalUsers || 0,
        active_shops: activeShops || 0,
        pending_approvals: pendingApprovals || 0,
        core_load: '2.4%', // Mocked compute metric
      },
      recent_users: recentUsers || [],
    });
  } catch (error: any) {
    console.error('Admin dashboard stats error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch dashboard stats' });
  }
});

export default router;
