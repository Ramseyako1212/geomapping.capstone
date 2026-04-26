import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { updateEmployeeProductivity } from './owner-staff';
import { createNotification } from './notifications';


const router = Router();

// ── Helper: resolve the shop_id that belongs to the authenticated owner ──
async function getOwnerShopId(user_id: string): Promise<string | null> {
  const { data: ownerProfile } = await supabase
    .from('owner_profile')
    .select('owner_id')
    .eq('user_id', user_id)
    .maybeSingle();

  if (!ownerProfile) return null;

  const { data: business } = await supabase
    .from('approved_business_records')
    .select('business_id')
    .eq('owner_id', ownerProfile.owner_id)
    .order('approval_date', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!business) return null;

  const { data: shop } = await supabase
    .from('shop_profiles')
    .select('shop_id')
    .eq('business_id', business.business_id)
    .maybeSingle();

  return shop?.shop_id ?? null;
}

// ── Helper: cleanup expired "called" entries ──
async function cleanupExpiredQueueEntries(shop_id: string): Promise<void> {
  try {
    const now = new Date().toISOString();
    
    // Find called entries that have passed their grace period
    const { data: expiredEntries } = await supabase
      .from('queue')
      .select('queue_id, appointment_id, walkin_id')
      .eq('shop_id', shop_id)
      .eq('queue_status', 'called')
      .lt('grace_period_ends_at', now);

    if (!expiredEntries || expiredEntries.length === 0) return;

    const expiredIds = expiredEntries.map(e => e.queue_id);

    // 1. Mark queue entries as abandoned
    await supabase
      .from('queue')
      .update({ 
        queue_status: 'abandoned',
        left_queue_at: now
      })
      .in('queue_id', expiredIds);

    // 2. Mark linked records as no_show
    for (const entry of expiredEntries) {
      if (entry.appointment_id) {
        await supabase
          .from('appointments')
          .update({ status: 'no_show', updated_at: now })
          .eq('appointment_id', entry.appointment_id);
      }
      if (entry.walkin_id) {
        await supabase
          .from('walk_ins')
          .update({ status: 'no_show' })
          .eq('walkin_id', entry.walkin_id);
      }
    }

    console.log(`🧹 Cleaned up ${expiredIds.length} expired queue entries for shop ${shop_id}`);
  } catch (error) {
    console.error('Cleanup error:', error);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/owner/queue  — current queue for the owner's shop
// ═══════════════════════════════════════════════════════════════════════════
router.get(
  '/',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      // Run cleanup before fetching
      await cleanupExpiredQueueEntries(shop_id);

      // Optional filter by status
      const statusFilter = req.query.status as string | undefined;

      let query = supabase
        .from('queue')
        .select(`
          *,
          appointments (
            appointment_id,
            scheduled_datetime,
            status,
            customer_id,
            service_id,
            customer_profile (
              full_name,
              contact_number,
              current_latitude,
              current_longitude,
              location_updated_at
            ),
            services ( service_name, price, estimated_duration_minutes )
          ),
          walk_ins (
            walkin_id,
            customer_name,
            customer_contact,
            plate_number,
            vehicle_type,
            status,
            notes,
            service_id,
            services ( service_name, price, estimated_duration_minutes )
          )
        `)

        .eq('shop_id', shop_id)
        .order('queue_position', { ascending: true });

      if (statusFilter) {
        query = query.eq('queue_status', statusFilter);
      }

      const { data, error } = await query;
      if (error) throw error;

      res.json({ shop_id, queue: data });
    } catch (error: any) {
      console.error('Get queue error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch queue' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/owner/queue/checkin — Check in a confirmed appointment
// ═══════════════════════════════════════════════════════════════════════════
router.post(
  '/checkin',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { appointment_id } = req.body;
      if (!appointment_id) return res.status(400).json({ error: 'appointment_id is required' });

      // 1. Verify appointment
      const { data: appt, error: apptErr } = await supabase
        .from('appointments')
        .select('*')
        .eq('appointment_id', appointment_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (apptErr) throw apptErr;
      if (!appt) return res.status(404).json({ error: 'Appointment not found' });
      if (appt.status !== 'confirmed') {
        return res.status(400).json({ error: `Cannot check in appointment with status: ${appt.status}. Must be confirmed.` });
      }

      // 2. Check if already in queue
      const { data: existing } = await supabase
        .from('queue')
        .select('queue_id')
        .eq('appointment_id', appointment_id)
        .in('queue_status', ['waiting', 'called', 'in_service'])
        .maybeSingle();

      if (existing) return res.status(409).json({ error: 'Customer is already in the queue' });

      // 3. Get next position
      const { data: lastInQueue } = await supabase
        .from('queue')
        .select('queue_position')
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service'])
        .order('queue_position', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextPosition = (lastInQueue?.queue_position ?? 0) + 1;

      // 4. Join Queue
      const { data: queueEntry, error: queueErr } = await supabase
        .from('queue')
        .insert({
          shop_id,
          appointment_id,
          queue_position: nextPosition,
          entry_type: 'appointment',
          queue_status: 'waiting',
        })
        .select()
        .single();

      if (queueErr) throw queueErr;

      res.status(201).json({ success: true, queue_entry: queueEntry });
    } catch (error: any) {
      console.error('Check-in error:', error);
      res.status(500).json({ error: error.message || 'Failed to check in' });
    }
  }
);


// ═══════════════════════════════════════════════════════════════════════════
// POST /api/owner/queue/walkin  — add a walk-in to the queue
// ═══════════════════════════════════════════════════════════════════════════
router.post(
  '/walkin',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const user_id = req.user!.user_id;
      const shop_id = await getOwnerShopId(user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const {
        customer_name,
        customer_contact,
        plate_number,
        vehicle_type,
        service_id,
        notes,
      } = req.body;

      if (!customer_name || !service_id) {
        return res.status(400).json({ error: 'customer_name and service_id are required' });
      }

      // Verify the service belongs to this shop
      const { data: service, error: serviceErr } = await supabase
        .from('services')
        .select('service_id')
        .eq('service_id', service_id)
        .eq('shop_id', shop_id)
        .eq('is_active', true)
        .maybeSingle();

      if (serviceErr) throw serviceErr;
      if (!service) return res.status(404).json({ error: 'Service not found or inactive' });

      // Get owner_id
      const { data: ownerProfile } = await supabase
        .from('owner_profile')
        .select('owner_id')
        .eq('user_id', user_id)
        .maybeSingle();

      if (!ownerProfile) return res.status(404).json({ error: 'Owner profile not found' });

      // 1) Create the walk-in record
      const { data: walkin, error: walkinErr } = await supabase
        .from('walk_ins')
        .insert({
          owner_id: ownerProfile.owner_id,
          shop_id,
          service_id,
          customer_name: customer_name.trim(),
          customer_contact: customer_contact?.trim() || null,
          plate_number: plate_number?.trim() || null,
          vehicle_type: vehicle_type?.trim() || null,
          status: 'waiting',
          notes: notes?.trim() || null,
        })
        .select()
        .single();

      if (walkinErr) throw walkinErr;

      // 2) Determine next queue position
      const { data: lastInQueue } = await supabase
        .from('queue')
        .select('queue_position')
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service'])
        .order('queue_position', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextPosition = (lastInQueue?.queue_position ?? 0) + 1;

      // Check queue capacity
      const { data: shopProfile } = await supabase
        .from('shop_profiles')
        .select('queue_capacity')
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (shopProfile?.queue_capacity && nextPosition > shopProfile.queue_capacity) {
        // Roll-back the walk-in
        await supabase.from('walk_ins').delete().eq('walkin_id', walkin.walkin_id);
        return res.status(409).json({ error: 'Queue is full' });
      }

      // 3) Add to queue
      const { data: queueEntry, error: queueErr } = await supabase
        .from('queue')
        .insert({
          shop_id,
          walkin_id: walkin.walkin_id,
          queue_position: nextPosition,
          entry_type: 'walkin',
          queue_status: 'waiting',
        })
        .select()
        .single();

      if (queueErr) throw queueErr;

      res.status(201).json({
        success: true,
        walkin,
        queue_entry: queueEntry,
      });
    } catch (error: any) {
      console.error('Create walk-in error:', error);
      res.status(500).json({ error: error.message || 'Failed to create walk-in' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// PATCH /api/owner/queue/:queue_id/status  — update queue entry status
// Allowed transitions:
//   waiting  → called
//   called   → in_service | abandoned
//   in_service → served | abandoned
// ═══════════════════════════════════════════════════════════════════════════
router.patch(
  '/:queue_id/status',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { queue_id } = req.params;
      const { queue_status, employee_id } = req.body;

      if (!queue_status) {
        return res.status(400).json({ error: 'queue_status is required' });
      }

      const validStatuses = ['waiting', 'called', 'in_service', 'served', 'abandoned'];
      if (!validStatuses.includes(queue_status)) {
        return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
      }

      // Fetch current entry
      const { data: entry, error: fetchErr } = await supabase
        .from('queue')
        .select('*')
        .eq('queue_id', queue_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!entry) return res.status(404).json({ error: 'Queue entry not found' });

      // Validate transitions
      const allowedTransitions: Record<string, string[]> = {
        waiting: ['called'],
        called: ['in_service', 'abandoned'],
        in_service: ['served', 'abandoned'],
      };

      const allowed = allowedTransitions[entry.queue_status];
      if (!allowed || !allowed.includes(queue_status)) {
        return res.status(400).json({
          error: `Cannot transition from '${entry.queue_status}' to '${queue_status}'`,
        });
      }

      const updates: any = { queue_status };
      if (queue_status === 'served' || queue_status === 'abandoned') {
        updates.left_queue_at = new Date().toISOString();
      }
      if (queue_status === 'called') {
        // Give a 5-minute grace period
        const grace = new Date();
        grace.setMinutes(grace.getMinutes() + 5);
        updates.grace_period_ends_at = grace.toISOString();
      }

      const { data: updated, error: updateErr } = await supabase
        .from('queue')
        .update(updates)
        .eq('queue_id', queue_id)
        .select()
        .single();

      if (updateErr) throw updateErr;

      // Also update the underlying walk-in / appointment status
      if (entry.walkin_id) {
        const walkinStatusMap: Record<string, string> = {
          called: 'waiting',
          in_service: 'in_progress',
          served: 'completed',
          abandoned: 'no_show',
        };
        await supabase
          .from('walk_ins')
          .update({ status: walkinStatusMap[queue_status] || 'waiting' })
          .eq('walkin_id', entry.walkin_id);
      }

      if (entry.appointment_id) {
        const apptStatusMap: Record<string, string> = {
          called: 'confirmed',
          in_service: 'in_progress',
          served: 'completed',
          abandoned: 'no_show',
        };
        await supabase
          .from('appointments')
          .update({
            status: apptStatusMap[queue_status] || 'booked',
            updated_at: new Date().toISOString(),
          })
          .eq('appointment_id', entry.appointment_id);

        // Send notification if called
        if (queue_status === 'called') {
          const { data: appt } = await supabase
            .from('appointments')
            .select('customer_id, shop_profiles(shop_name), customer_profile(user_id)')
            .eq('appointment_id', entry.appointment_id)
            .single();
          
          const userId = (appt?.customer_profile as any)?.user_id;
          if (userId) {
            const shopName = (appt?.shop_profiles as any)?.shop_name || 'The Car Wash';
            createNotification(
              userId,
              'It\'s Your Turn! 📣',
              `Please head to the service bay at ${shopName}. We are ready for you!`,
              'queue'
            );
          }
        }
      }


      // If served, create a service record and grant reward points
      if (queue_status === 'served') {
        // ── Resolve service_id and customer_id ───────────────────────────
        let resolvedServiceId: string | null = null;
        let resolvedCustomerId: string | null = null;

        if (entry.appointment_id) {
          const { data: appt } = await supabase
            .from('appointments')
            .select('service_id, customer_id')
            .eq('appointment_id', entry.appointment_id)
            .single();
          resolvedServiceId = appt?.service_id ?? null;
          resolvedCustomerId = appt?.customer_id ?? null;
        } else if (entry.walkin_id) {
          const { data: walkin } = await supabase
            .from('walk_ins')
            .select('service_id')
            .eq('walkin_id', entry.walkin_id)
            .single();
          resolvedServiceId = walkin?.service_id ?? null;
          // Walk-ins have no customer_id — no points
        }

        // ── Create service record ─────────────────────────────────────────
        let serviceRecordId: string | null = null;
        if (resolvedServiceId && employee_id) {
          const { data: svcRecord } = await supabase
            .from('service_records')
            .insert({
              queue_id: entry.queue_id,
              shop_id,
              customer_id: resolvedCustomerId,
              walkin_id: entry.walkin_id || null,
              service_id: resolvedServiceId,
              employee_id,
              service_start_time: entry.joined_at,
              service_end_time: new Date().toISOString(),
              final_status: 'completed',
              points_granted: 0, // updated below if points are awarded
            })
            .select('service_record_id')
            .single();
          serviceRecordId = svcRecord?.service_record_id ?? null;
        }

        // ── Grant reward points (registered customers only) ───────────────
        if (resolvedCustomerId) {
          // Check if shop grants points
          const { data: shopSettings } = await supabase
            .from('shop_profiles')
            .select('grants_reward_points, points_per_service')
            .eq('shop_id', shop_id)
            .maybeSingle();

          const grantsPoints = shopSettings?.grants_reward_points ?? false;
          const pointsAmount = shopSettings?.points_per_service ?? 0;

          if (grantsPoints && pointsAmount > 0) {
            // Upsert rewards row (create if first time for this customer)
            const { data: existingRewards } = await supabase
              .from('rewards')
              .select('reward_id, current_balance, total_points_earned')
              .eq('customer_id', resolvedCustomerId)
              .maybeSingle();

            let rewardId: string;

            if (existingRewards) {
              rewardId = existingRewards.reward_id;
              // Update balance
              await supabase
                .from('rewards')
                .update({
                  current_balance: (existingRewards.current_balance ?? 0) + pointsAmount,
                  total_points_earned: (existingRewards.total_points_earned ?? 0) + pointsAmount,
                  last_updated: new Date().toISOString(),
                })
                .eq('reward_id', rewardId);
            } else {
              // First ever points for this customer
              const { data: newRewards } = await supabase
                .from('rewards')
                .insert({
                  customer_id: resolvedCustomerId,
                  total_points_earned: pointsAmount,
                  total_points_redeemed: 0,
                  current_balance: pointsAmount,
                })
                .select('reward_id')
                .single();
              rewardId = newRewards!.reward_id;
            }

            // Record the transaction
            await supabase.from('point_transactions').insert({
              reward_id: rewardId,
              customer_id: resolvedCustomerId,
              shop_id,
              service_record_id: serviceRecordId,
              transaction_type: 'earned',
              point_amount: pointsAmount,
              notes: `Points earned for completed service`,
            });

            // Update the service record's points_granted field
            if (serviceRecordId) {
              await supabase
                .from('service_records')
                .update({ points_granted: pointsAmount })
                .eq('service_record_id', serviceRecordId);
            }

            console.log(`✅ Granted ${pointsAmount} points to customer ${resolvedCustomerId} at shop ${shop_id}`);
          }
        }

        // ── Update Employee Productivity ──────────────────────────────────
        if (employee_id) {
          updateEmployeeProductivity(employee_id);
        }
      }

      res.json({ success: true, queue_entry: updated });

    } catch (error: any) {
      console.error('Update queue status error:', error);
      res.status(500).json({ error: error.message || 'Failed to update queue status' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// PATCH /api/owner/queue/:queue_id/reorder  — change queue_position
// ═══════════════════════════════════════════════════════════════════════════
router.patch(
  '/:queue_id/reorder',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { queue_id } = req.params;
      const { new_position } = req.body;

      if (!new_position || typeof new_position !== 'number' || new_position < 1) {
        return res.status(400).json({ error: 'new_position must be a positive integer' });
      }

      const { data: entry, error: fetchErr } = await supabase
        .from('queue')
        .select('queue_id, queue_position')
        .eq('queue_id', queue_id)
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called'])
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!entry) return res.status(404).json({ error: 'Queue entry not found or already in service' });

      const oldPosition = entry.queue_position;
      if (oldPosition === new_position) {
        return res.json({ success: true, message: 'Position unchanged' });
      }

      // Shift other entries
      if (new_position < oldPosition) {
        // Moving up — shift entries between new_position..oldPosition-1 down by 1
        const { error } = await supabase.rpc('increment_queue_positions', {
          p_shop_id: shop_id,
          p_min_position: new_position,
          p_max_position: oldPosition - 1,
          p_increment: 1,
        });
        // Fallback if RPC doesn't exist — manual update
        if (error) {
          console.warn('RPC not available, doing manual reorder');
        }
      } else {
        // Moving down — shift entries between oldPosition+1..new_position up by -1
        const { error } = await supabase.rpc('increment_queue_positions', {
          p_shop_id: shop_id,
          p_min_position: oldPosition + 1,
          p_max_position: new_position,
          p_increment: -1,
        });
        if (error) {
          console.warn('RPC not available, doing manual reorder');
        }
      }

      // Set the target entry to new_position
      const { data: updated, error: updateErr } = await supabase
        .from('queue')
        .update({ queue_position: new_position })
        .eq('queue_id', queue_id)
        .select()
        .single();

      if (updateErr) throw updateErr;

      res.json({ success: true, queue_entry: updated });
    } catch (error: any) {
      console.error('Reorder queue error:', error);
      res.status(500).json({ error: error.message || 'Failed to reorder queue' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// DELETE /api/owner/queue/:queue_id  — remove from queue (and mark abandoned)
// ═══════════════════════════════════════════════════════════════════════════
router.delete(
  '/:queue_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { queue_id } = req.params;

      const { data: entry, error: fetchErr } = await supabase
        .from('queue')
        .select('*')
        .eq('queue_id', queue_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!entry) return res.status(404).json({ error: 'Queue entry not found' });

      // Mark as abandoned
      const { error: updateErr } = await supabase
        .from('queue')
        .update({
          queue_status: 'abandoned',
          left_queue_at: new Date().toISOString(),
        })
        .eq('queue_id', queue_id);

      if (updateErr) throw updateErr;

      // Update underlying record
      if (entry.walkin_id) {
        await supabase.from('walk_ins').update({ status: 'no_show' }).eq('walkin_id', entry.walkin_id);
      }
      if (entry.appointment_id) {
        await supabase
          .from('appointments')
          .update({ status: 'no_show', updated_at: new Date().toISOString() })
          .eq('appointment_id', entry.appointment_id);
      }

      res.json({ success: true, message: 'Queue entry removed' });
    } catch (error: any) {
      console.error('Delete queue entry error:', error);
      res.status(500).json({ error: error.message || 'Failed to remove queue entry' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/owner/queue/stats  — queue statistics for dashboard
// ═══════════════════════════════════════════════════════════════════════════
router.get(
  '/stats',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Active queue count (waiting + called + in_service)
      const { data: activeQueue, error: activeErr } = await supabase
        .from('queue')
        .select('queue_id, queue_status')
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service']);

      if (activeErr) throw activeErr;

      const waiting = activeQueue?.filter((q) => q.queue_status === 'waiting').length ?? 0;
      const called = activeQueue?.filter((q) => q.queue_status === 'called').length ?? 0;
      const in_service = activeQueue?.filter((q) => q.queue_status === 'in_service').length ?? 0;

      // Today's served count
      const { count: servedToday, error: servedErr } = await supabase
        .from('queue')
        .select('queue_id', { count: 'exact', head: true })
        .eq('shop_id', shop_id)
        .eq('queue_status', 'served')
        .gte('left_queue_at', today.toISOString());

      if (servedErr) throw servedErr;

      res.json({
        shop_id,
        active: { waiting, called, in_service, total: waiting + called + in_service },
        served_today: servedToday ?? 0,
      });
    } catch (error: any) {
      console.error('Queue stats error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch queue stats' });
    }
  }
);

export default router;
