import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { SystemSettingsService } from '../services/system-settings';
import { AuditService } from '../services/audit';

const router = Router();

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
          personal_id_type: pending.personal_id_type,
          personal_id_front_url: pending.personal_id_front_url,
          personal_id_back_url: pending.personal_id_back_url,
          shop_photo_url: pending.shop_photo_url,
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
      .update({ registration_status: 'approved' })
      .eq('owner_id', pendingRegistration.owner_id);

    await AuditService.logAdminAction(adminId, 'SHOP_APPROVED', shopProfile.shop_id, {
      shop_name: shopProfile.shop_name,
      owner_id: pendingRegistration.owner_id,
      notes: review_notes
    });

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

    await AuditService.logAdminAction(req.user!.user_id, 'SHOP_REJECTED', pendingId, {
      owner_id: pendingRegistration.owner_id,
      notes: review_notes
    });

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

    res.json({
      success: true,
      data: data || [],
    });
  } catch (error: any) {
    console.error('Admin infrastructure fetch error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch infrastructure data' });
  }
});

/**
 * POST /api/admin/infrastructure
 * Create a new infrastructure node
 */
router.post('/infrastructure', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    console.log('[Admin] Infrastructure creation request received:', req.body);
    const { name, layer_type, address, latitude, longitude, notes, is_active, admin_user_id } = req.body;

    console.log('[Admin] Resolving admin_id for user:', admin_user_id || 'Fallback Search');
    const adminId = await getAdminId(admin_user_id);
    console.log('[Admin] Resolved admin_id:', adminId);

    const { data, error } = await supabase
      .from('add_on_map_layers')
      .insert([
        {
          admin_id: adminId,
          name,
          layer_type,
          address,
          latitude,
          longitude,
          notes,
          is_active: is_active ?? true,
        },
      ])
      .select()
      .single();

    if (error) {
      console.error('[Admin] Database insert error:', error);
      throw error;
    }

    console.log('[Admin] Infrastructure node created successfully:', data.layer_id);
    res.json({
      success: true,
      message: 'Infrastructure node created successfully',
      data,
    });
  } catch (error: any) {
    console.error('Admin infrastructure create error:', error);
    res.status(500).json({ error: error.message || 'Failed to create infrastructure node' });
  }
});

/**
 * PATCH /api/admin/infrastructure/:id
 * Update an existing infrastructure node
 */
router.patch('/infrastructure/:id', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, layer_type, address, latitude, longitude, notes, is_active } = req.body;

    const { data, error } = await supabase
      .from('add_on_map_layers')
      .update({
        name,
        layer_type,
        address,
        latitude,
        longitude,
        notes,
        is_active,
        created_at: new Date().toISOString(), // Optional: track update
      })
      .eq('layer_id', id)
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      message: 'Infrastructure node updated successfully',
      data,
    });
  } catch (error: any) {
    console.error('Admin infrastructure update error:', error);
    res.status(500).json({ error: error.message || 'Failed to update infrastructure node' });
  }
});

/**
 * DELETE /api/admin/infrastructure/:id
 * Remove an infrastructure node
 */
router.delete('/infrastructure/:id', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const { error } = await supabase
      .from('add_on_map_layers')
      .delete()
      .eq('layer_id', id);

    if (error) throw error;

    res.json({
      success: true,
      message: 'Infrastructure node deleted successfully',
    });
  } catch (error: any) {
    console.error('Admin infrastructure delete error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete infrastructure node' });
  }
});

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

    // Fetch profiles in parallel
    const [customerRes, ownerRes, adminRes] = await Promise.all([
      supabase.from('customer_profile').select('user_id, full_name, contact_number'),
      supabase.from('owner_profile').select('user_id, full_name, contact_number'),
      supabase.from('admin_profile').select('user_id, full_name, contact_number')
    ]);

    const profileMap = new Map();

    [...(customerRes.data || []), ...(ownerRes.data || []), ...(adminRes.data || [])].forEach(p => {
      profileMap.set(p.user_id, p);
    });

    const enrichedUsers = users.map(u => ({
      ...u,
      full_name: profileMap.get(u.user_id)?.full_name || 'Unknown User',
      contact_number: profileMap.get(u.user_id)?.contact_number || null,
    }));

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
    const { id } = req.params;
    const { is_active } = req.body;

    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active must be a boolean' });
    }

    const { data, error } = await supabase
      .from('users')
      .update({ is_active })
      .eq('user_id', id)
      .select('user_id, is_active')
      .single();

    if (error) throw error;

    await AuditService.logAdminAction(req.user!.user_id, 'USER_STATUS_TOGGLE', id, {
      is_active,
      target_user_id: id
    });

    res.json({ success: true, data });
  } catch (error: any) {
    console.error('Admin update user status error:', error);
    res.status(500).json({ error: error.message || 'Failed to update user status' });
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
      roleFilter = ['customer', 'owner', 'admin'];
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
    const { enabled, message } = req.body;
    console.log(`🛡️ [Maintenance] Attempting update: enabled=${enabled}, message="${message}"`);
    
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ error: 'Invalid payload: enabled status missing' });
    }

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
 * GET /api/admin/logs
 * Fetch system audit logs for administrative monitoring
 */
router.get('/logs', authMiddleware, roleMiddleware(['admin']), async (req: Request, res: Response) => {
  try {
    const { limit = 50, offset = 0, action_type, severity } = req.query;

    let query = supabase
      .from('system_logs')
      .select('*', { count: 'exact' });

    if (action_type) query = query.eq('action_type', action_type);
    if (severity) query = query.eq('severity', severity);

    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(Number(offset), Number(offset) + Number(limit) - 1);

    if (error) throw error;

    res.json({
      success: true,
      data: data || [],
      total: count || 0
    });
  } catch (error: any) {
    console.error('Admin fetch logs error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch logs' });
  }
});

export default router;
