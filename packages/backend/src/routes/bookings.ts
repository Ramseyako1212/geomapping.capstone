import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { BookingSchema } from '../validators/schemas';
import { createNotification } from './notifications';
import { getAvailableSlots } from '../utils/booking-discovery';
import { AuditService } from '../services/audit';

const router = Router();

// ── Helper: get user_id from customer_id ──────────────────────────────────
async function getUserFromCustomer(customer_id: string): Promise<string | null> {
  const { data } = await supabase
    .from('customer_profile')
    .select('user_id')
    .eq('customer_id', customer_id)
    .maybeSingle();
  return data?.user_id ?? null;
}

// ── Helper: resolve the staff assigned to a booking ────────────────────────
// Pulls from queue.employee_id, queue.assigned_staff_ids (jsonb array), and
// service_records.employee_id. Returns deduped list of {full_name, position}.
// Used by history endpoints to surface who actually worked on the wash.
async function resolveStaffForBooking(
  queueId: string | null | undefined,
  serviceRecordEmployeeId: string | null | undefined
): Promise<Array<{ employee_id: string; full_name: string; position: string | null }>> {
  const ids = new Set<string>();
  if (serviceRecordEmployeeId) ids.add(serviceRecordEmployeeId);

  if (queueId) {
    const { data: qe } = await supabase
      .from('queue')
      .select('employee_id, assigned_staff_ids')
      .eq('queue_id', queueId)
      .maybeSingle();

    if (qe?.employee_id) ids.add(qe.employee_id);

    const assigned = (qe as any)?.assigned_staff_ids;
    if (Array.isArray(assigned)) {
      for (const sid of assigned) {
        if (typeof sid === 'string' && sid.length > 0) ids.add(sid);
      }
    }
  }

  if (ids.size === 0) return [];

  const { data: employees } = await supabase
    .from('employees')
    .select('employee_id, full_name, position')
    .in('employee_id', Array.from(ids));

  return (employees ?? []).map((e: any) => ({
    employee_id: e.employee_id,
    full_name: e.full_name,
    position: e.position ?? null,
  }));
}


// ── Helper: get customer_id from user_id (Auto-Repair) ─────────────────────
async function getCustomerId(user_id: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('customer_profile')
    .select('customer_id')
    .eq('user_id', user_id)
    .maybeSingle();

  if (data?.customer_id) return data.customer_id;

  // Auto-Repair: Create missing profile
  const { data: user } = await supabase.from('users').select('email').eq('user_id', user_id).single();
  const email = user?.email || 'user';
  
  const { data: newProfile, error: insertError } = await supabase
    .from('customer_profile')
    .insert([{ user_id, full_name: email.split('@')[0] }])
    .select('customer_id')
    .single();

  if (insertError) {
    console.error('Auto-repair customer_profile failed:', insertError);
    return null;
  }
  
  return newProfile?.customer_id ?? null;
}

// ── Helper: get owner's shop_id from user_id ──────────────────────────────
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

// ── Helper: refund points if appointment was paid with points ─────────────
async function refundPoints(appointment_id: string): Promise<void> {
  try {
    // 1. Fetch appointment details
    const { data: appt, error: fetchErr } = await supabase
      .from('appointments')
      .select('customer_id, shop_id, payment_method, points_spent, status')
      .eq('appointment_id', appointment_id)
      .single();

    if (fetchErr || !appt) {
      console.warn(`[Refund] Could not find appointment ${appointment_id} for refund`);
      return;
    }

    // 2. Only refund if points were spent
    if (appt.payment_method === 'points' && (appt.points_spent ?? 0) > 0) {
      console.log(`[Refund] Processing ${appt.points_spent} points refund for appt ${appointment_id}`);
      
      // 3. Get reward record
      const { data: rewards } = await supabase
        .from('rewards')
        .select('reward_id, current_balance')
        .eq('customer_id', appt.customer_id)
        .maybeSingle();

      if (rewards) {
        // 4. Update balance
        const { error: updateErr } = await supabase
          .from('rewards')
          .update({
            current_balance: (rewards.current_balance ?? 0) + appt.points_spent!,
            last_updated: new Date().toISOString()
          })
          .eq('reward_id', rewards.reward_id);

        if (updateErr) throw updateErr;

        // 5. Record transaction
        await supabase.from('point_transactions').insert({
          reward_id: rewards.reward_id,
          customer_id: appt.customer_id,
          shop_id: appt.shop_id,
          transaction_type: 'adjusted',
          point_amount: appt.points_spent!,
          notes: `Refund for cancelled appointment ${appointment_id}`
        });
        
        console.log(`[Refund] Successfully refunded ${appt.points_spent} points to customer ${appt.customer_id}`);
      }
    }
  } catch (err) {
    console.error('[Refund] Failed to process refund:', err);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  CUSTOMER ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// POST /api/bookings
// Customer creates a new appointment.
// Body: { shop_id, service_id, scheduled_datetime, vehicle_type?, plate_number?, notes? }
// ───────────────────────────────────────────────────────────────────────────
router.post(
  '/',
  authMiddleware,
  roleMiddleware(['customer']),
  validateRequest(BookingSchema),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const {
        shop_id,
        service_id,
        scheduled_datetime,
        vehicle_type,
        plate_number,
        notes,
        payment_method,
        points_to_redeem: rawPointsToRedeem,
      } = req.body;

      if (!shop_id || !service_id || !scheduled_datetime) {
        return res.status(400).json({ error: 'shop_id, service_id, and scheduled_datetime are required' });
      }

      // ── Customer-locked partial-discount redemption ─────────────────────
      // Distinct from `payment_method='points'` (full pay-with-points). The
      // value is stored on the appointment and consumed by owner-queue.ts
      // when the wash transitions to "Service Complete". Points are NOT
      // deducted here, so cancelled / no-show bookings never burn points.
      let pointsToRedeemPartial = Number(rawPointsToRedeem ?? 0);
      if (!Number.isFinite(pointsToRedeemPartial)) pointsToRedeemPartial = 0;
      if (payment_method === 'points') {
        // Conflict with full pay-with-points -> ignore the partial value.
        pointsToRedeemPartial = 0;
      } else if (pointsToRedeemPartial > 0) {
        if (
          !Number.isInteger(pointsToRedeemPartial) ||
          pointsToRedeemPartial < 0 ||
          pointsToRedeemPartial > 100 ||
          pointsToRedeemPartial % 10 !== 0
        ) {
          return res.status(400).json({
            error: 'points_to_redeem must be a non-negative multiple of 10 between 0 and 100',
          });
        }
        const { data: balanceRow } = await supabase
          .from('rewards')
          .select('current_balance')
          .eq('customer_id', customer_id)
          .maybeSingle();
        const currentBalance = Number(balanceRow?.current_balance ?? 0);
        if (pointsToRedeemPartial > currentBalance) {
          return res.status(400).json({
            error: `Insufficient points. You chose ${pointsToRedeemPartial}, but only have ${currentBalance}.`,
          });
        }
      }

      // Validate the shop exists and is active
      const { data: shop } = await supabase
        .from('shop_profiles')
        .select('shop_id, shop_name, queue_capacity')
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (!shop) {
        return res.status(404).json({ error: 'Shop not found' });
      }

      // Validate service belongs to the shop and is active
      const { data: service } = await supabase
        .from('services')
        .select('service_id, service_name, price, estimated_duration_minutes')
        .eq('service_id', service_id)
        .eq('shop_id', shop_id)
        .eq('is_active', true)
        .maybeSingle();

      if (!service) {
        return res.status(404).json({ error: 'Service not found or inactive' });
      }

      // Validate scheduled time is in the future
      const scheduledDate = new Date(scheduled_datetime);
      if (scheduledDate <= new Date()) {
        return res.status(400).json({ error: 'Scheduled time must be in the future' });
      }

      // Validate booking is within 30 days
      const maxDate = new Date();
      maxDate.setDate(maxDate.getDate() + 30);
      if (scheduledDate > maxDate) {
        return res.status(400).json({ error: 'Booking cannot be more than 30 days in advance' });
      }

      // ── New Validations: Operating Hours & Capacity ──
      const dayOfWeek = scheduledDate.getDay();
      const scheduledTime = scheduledDate.toTimeString().split(' ')[0]; // HH:mm:ss

      // 1. Check Operating Hours
      const { data: hours } = await supabase
        .from('operating_hours')
        .select('*')
        .eq('shop_id', shop_id)
        .eq('day_of_week', dayOfWeek)
        .maybeSingle();

      if (hours) {
        if (hours.is_closed) {
          return res.status(400).json({ error: 'Shop is closed on this day' });
        }
        if (scheduledTime < hours.open_time || scheduledTime > hours.close_time) {
          return res.status(400).json({ error: `Shop is only open between ${hours.open_time} and ${hours.close_time}` });
        }
      }


      // 2. Check Capacity — Dynamic Interval Overlap using washing_bays
      // Fetch shop's washing_bays (how many cars can be worked on simultaneously)
      const { data: shopFull } = await supabase
        .from('shop_profiles')
        .select('queue_capacity, washing_bays')
        .eq('shop_id', shop_id)
        .maybeSingle();

      const washingBays = shopFull?.washing_bays ?? 1;
      const serviceDuration = service.estimated_duration_minutes ?? 60;
      const newStart = scheduledDate;
      const newEnd = new Date(newStart.getTime() + serviceDuration * 60000);

      // Fetch all active overlapping appointments for this shop
      const { data: existingAppts } = await supabase
        .from('appointments')
        .select('scheduled_datetime, services(estimated_duration_minutes)')
        .eq('shop_id', shop_id)
        .gte('scheduled_datetime', new Date(newStart.getTime() - 24 * 3600000).toISOString()) // within today
        .lte('scheduled_datetime', newEnd.toISOString())
        .in('status', ['booked', 'confirmed', 'in_progress']);

      // Count how many existing bookings overlap with the new booking's time window
      let overlappingCount = 0;
      for (const appt of (existingAppts ?? [])) {
        const apptStart = new Date(appt.scheduled_datetime);
        const apptDuration = (appt.services as any)?.estimated_duration_minutes ?? 60;
        const apptEnd = new Date(apptStart.getTime() + apptDuration * 60000);
        // Overlap condition: apptStart < newEnd AND apptEnd > newStart
        if (apptStart < newEnd && apptEnd > newStart) {
          overlappingCount++;
        }
      }

      if (overlappingCount >= washingBays) {
        return res.status(409).json({ 
          error: `All ${washingBays} washing bay(s) are occupied during this time. Please choose a different slot.` 
        });
      }


      // 3. Check for duplicate booking (same customer, ANY shop, overlapping time window)
      //    This prevents a customer from having two bookings at the same time across different shops.
      const slotStart = new Date(scheduledDate.getTime() - 30 * 60000).toISOString();
      const slotEnd = new Date(scheduledDate.getTime() + 30 * 60000).toISOString();

      const { count: conflictCount } = await supabase
        .from('appointments')
        .select('appointment_id', { count: 'exact', head: true })
        .eq('customer_id', customer_id)
        // NOTE: No shop_id filter — checks globally across all shops
        .gte('scheduled_datetime', slotStart)
        .lte('scheduled_datetime', slotEnd)
        .in('status', ['booked', 'confirmed', 'in_progress']);

      if (conflictCount && conflictCount > 0) {
        return res.status(409).json({ error: 'You already have a booking during this time slot. Please choose a different time.' });
      }

      // 4. Handle "Pay with Points" logic
      let pointsToRedeem = 0;
      if (payment_method === 'points') {
        const conversionRate = 10; // ₱10 = 1 pt
        pointsToRedeem = Math.floor(Number(service.price) / conversionRate);

        if (pointsToRedeem <= 0) {
          return res.status(400).json({ error: 'This service is too cheap to pay with points' });
        }

        // Check customer balance
        const { data: rewards, error: rewardsErr } = await supabase
          .from('rewards')
          .select('reward_id, current_balance, total_points_redeemed')
          .eq('customer_id', customer_id)
          .maybeSingle();

        if (rewardsErr || !rewards || (rewards.current_balance ?? 0) < pointsToRedeem) {
          return res.status(400).json({ 
            error: `Insufficient points. Needed: ${pointsToRedeem}, Have: ${rewards?.current_balance ?? 0}` 
          });
        }

        // Deduct points
        const { error: deductErr } = await supabase
          .from('rewards')
          .update({ 
            current_balance: rewards.current_balance - pointsToRedeem,
            total_points_redeemed: (rewards.total_points_redeemed ?? 0) + pointsToRedeem,
            last_updated: new Date().toISOString()
          })
          .eq('reward_id', rewards.reward_id);

        if (deductErr) throw deductErr;

        // Record transaction
        await supabase.from('point_transactions').insert({
          reward_id: rewards.reward_id,
          customer_id,
          shop_id,
          transaction_type: 'redeemed',
          point_amount: pointsToRedeem,
          notes: `Paid for ${service.service_name} with points`
        });
      }

      // Create appointment - Auto-Accept by setting status to 'confirmed'
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dayName = days[scheduledDate.getDay()];
      const timeStr = scheduledDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const bookingLabel = `Booked for ${dayName} at ${timeStr}`;

      const { data: appointment, error } = await supabase
        .from('appointments')
        .insert({
          customer_id,
          shop_id,
          service_id,
          scheduled_datetime: scheduledDate.toISOString(),
          // BookingSchema enforces non-empty trimmed strings; the schema
          // also uppercases plate_number for storage consistency.
          vehicle_type: vehicle_type,
          plate_number: plate_number,
          notes: notes ? `${notes.trim()} (${bookingLabel})` : bookingLabel,
          status: 'confirmed', // Changed from 'booked' to 'confirmed' for auto-accept
          payment_method: payment_method || 'cash',
          points_spent: pointsToRedeem,
          points_to_redeem: pointsToRedeemPartial,
        })
        .select(`
          appointment_id,
          status,
          scheduled_datetime,
          vehicle_type,
          plate_number,
          notes,
          created_at,
          payment_method,
          points_spent,
          points_to_redeem,
          shop_profiles ( shop_id, shop_name, shop_address, contact_number ),
          services ( service_id, service_name, price, estimated_duration_minutes )
        `)
        .single();

      if (error) throw error;

      // ── AUTO-QUEUE LOGIC ──
      // Automatically add to live queue if the appointment is confirmed
      try {
        const { data: lastInQueue } = await supabase
          .from('queue')
          .select('queue_position')
          .eq('shop_id', shop_id)
          .in('queue_status', ['waiting', 'called', 'in_service'])
          .order('queue_position', { ascending: false })
          .limit(1)
          .maybeSingle();

        const nextPosition = (lastInQueue?.queue_position ?? 0) + 1;

        await supabase.from('queue').insert({
          shop_id,
          appointment_id: appointment.appointment_id,
          queue_position: nextPosition,
          entry_type: 'appointment',
          queue_status: 'waiting',
        });
        console.log(`[AutoQueue] Added Appt ${appointment.appointment_id} to position ${nextPosition}`);
      } catch (queueErr) {
        console.error('[AutoQueue Error] Failed to auto-queue:', queueErr);
        // We don't fail the whole request if auto-queueing fails, 
        // as the booking itself is already saved.
      }

      void AuditService.log({
        action_type: 'BOOKING_CREATED',
        actor_id: req.user!.user_id,
        actor_role: 'customer',
        target_id: appointment.appointment_id,
        target_type: 'appointments',
        details: {
          shop_id,
          service_id,
          scheduled_datetime: appointment.scheduled_datetime,
          points_to_redeem: pointsToRedeem,
        },
        severity: 'info',
      });

      res.status(201).json({ success: true, appointment, points_redeemed: pointsToRedeem });
    } catch (error: any) {
      console.error('Create booking error:', error);
      res.status(500).json({ error: error.message || 'Failed to create booking' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// GET /api/bookings/my
// Customer retrieves their own appointments (active + history)
// Query params: ?status=active|history|all (default: all)
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/my',
  authMiddleware,
  roleMiddleware(['customer']),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const filter = (req.query.status as string) || 'all';

      let query = supabase
        .from('appointments')
        .select(`
          appointment_id,
          status,
          scheduled_datetime,
          vehicle_type,
          plate_number,
          notes,
          created_at,
          updated_at,
          payment_method,
          points_spent,
          points_to_redeem,
          shop_profiles ( shop_id, shop_name, shop_address, contact_number, latitude, longitude ),
          services ( service_id, service_name, price, estimated_duration_minutes, reward_points ),
          queue ( queue_id, queue_position, queue_status, joined_at )
        `)
        .eq('customer_id', customer_id)
        .order('scheduled_datetime', { ascending: false });

      if (filter === 'active') {
        query = query.in('status', ['booked', 'confirmed', 'in_progress', 'called']);
      } else if (filter === 'history') {
        query = query.in('status', ['completed', 'cancelled', 'no_show', 'done']);
      }

      const { data, error } = await query;
      if (error) throw error;

      const appointments: any[] = data ?? [];

      // ── Enrich completed appointments with service_record + feedback info ──
      for (const appt of appointments) {
        if (appt.status === 'completed' || appt.status === 'done') {
          // 1. Try to find precise record via queue link
          const queueData = appt.queue;
          let queueId: string | null = null;
          if (Array.isArray(queueData) && queueData.length > 0) {
            queueId = queueData[0].queue_id;
          } else if (queueData && typeof queueData === 'object' && !Array.isArray(queueData)) {
            queueId = (queueData as any).queue_id;
          }

          let svcRec = null;

          if (queueId) {
            const { data } = await supabase
              .from('service_records')
              .select('service_record_id, final_amount_paid, discount_amount, points_redeemed, original_price, points_granted, service_end_time, employee_id')
              .eq('queue_id', queueId)
              .maybeSingle();
            svcRec = data;
          }

          // 2. Fallback: Search by service_id and customer_id if queue link is missing
          if (!svcRec) {
            const { data } = await supabase
              .from('service_records')
              .select('service_record_id, final_amount_paid, discount_amount, points_redeemed, original_price, points_granted, service_end_time, employee_id')
              .eq('customer_id', customer_id)
              .eq('service_id', appt.services?.service_id)
              .order('service_end_time', { ascending: false })
              .limit(1)
              .maybeSingle();
            svcRec = data;
          }

          const shopId = (appt.shop_profiles as any)?.shop_id || appt.shop_id;

          if (svcRec) {
            appt.service_record_id = svcRec.service_record_id;
            appt.final_amount_paid = svcRec.final_amount_paid;
            appt.discount_amount = svcRec.discount_amount ?? 0;
            appt.points_redeemed = svcRec.points_redeemed ?? 0;
            // Full Service Summary breakdown for the history card
            appt.original_price = svcRec.original_price ?? appt.services?.price ?? null;
            appt.points_granted = svcRec.points_granted ?? 0;
            appt.service_end_time = svcRec.service_end_time ?? null;

            // Resolve staff who actually performed the service (lead + team)
            // for display in the customer's "View Details" sheet.
            appt.assigned_staff = await resolveStaffForBooking(
              queueId,
              (svcRec as any).employee_id ?? null
            );

            // Only check feedback linked directly to this service record.
            // No time-window fallback — that causes cross-booking false positives
            // when multiple bookings exist at the same shop on the same day.
            const { data: fb } = await supabase
              .from('feedbacks')
              .select('feedback_id')
              .eq('service_record_id', svcRec.service_record_id)
              .maybeSingle();

            appt.has_feedback = !!fb;
          } else {
            appt.service_record_id = `pending_${appt.appointment_id}`;

            // No service_records row yet (e.g. legacy completion or insert
            // skipped because no active employee was available). Compute the
            // full receipt from the customer-locked points_to_redeem so the
            // Service Summary stays internally consistent (Base − Discount =
            // Total). Without this, the UI would show the un-discounted base
            // price as Total Paid and a discount line that doesn't subtract.
            const basePrice = Number(appt.services?.price) || 0;
            const lockedRedeem = Math.min(Number(appt.points_to_redeem) || 0, 100);
            const fallbackDiscount = basePrice * (lockedRedeem / 1000);
            const grantedPoints = Number(appt.services?.reward_points) || 1;

            appt.original_price    = basePrice;
            appt.discount_amount   = fallbackDiscount;
            appt.points_redeemed   = lockedRedeem;
            appt.points_granted    = grantedPoints;
            appt.final_amount_paid = Math.max(0, basePrice - fallbackDiscount);
            appt.assigned_staff    = await resolveStaffForBooking(queueId, null);

            // No service record row: reviews are stored with service_record_id = NULL.
            // Match only those rows in a bounded window after the appointment time so
            // late reviews still count (the old 2-hour cap hid valid submissions).
            if (shopId && appt.scheduled_datetime) {
              const apptTime = new Date(appt.scheduled_datetime).getTime();
              const windowEnd = new Date(apptTime + 366 * 24 * 60 * 60 * 1000).toISOString();
              const { data: fb } = await supabase
                .from('feedbacks')
                .select('feedback_id')
                .eq('customer_id', customer_id)
                .eq('shop_id', shopId)
                .is('service_record_id', null)
                .gte('submitted_at', appt.scheduled_datetime)
                .lte('submitted_at', windowEnd)
                .order('submitted_at', { ascending: false })
                .limit(1)
                .maybeSingle();
              appt.has_feedback = !!fb;
            } else {
              appt.has_feedback = false;
            }
          }
        }
      }

      // Separation of active vs history for convenience
      const active = appointments.filter(a => ['booked', 'confirmed', 'in_progress', 'called'].includes(a.status));
      const history = appointments.filter(a => ['completed', 'cancelled', 'no_show', 'done'].includes(a.status));

      res.json({ appointments, active, history });
    } catch (error: any) {
      console.error('Get my bookings error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch bookings' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// DELETE /api/bookings/:appointment_id
// Customer cancels their own booking (only if booked or confirmed)
// ───────────────────────────────────────────────────────────────────────────
router.delete(
  '/:appointment_id',
  authMiddleware,
  roleMiddleware(['customer']),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const { appointment_id } = req.params;

      // Verify ownership and status
      const { data: existing } = await supabase
        .from('appointments')
        .select('appointment_id, status, shop_id')
        .eq('appointment_id', appointment_id)
        .eq('customer_id', customer_id)
        .maybeSingle();

      if (!existing) {
        return res.status(404).json({ error: 'Booking not found' });
      }

      if (!['booked', 'confirmed'].includes(existing.status)) {
        return res.status(409).json({ error: `Cannot cancel a booking that is already ${existing.status}` });
      }

      const { data, error } = await supabase
        .from('appointments')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('appointment_id', appointment_id)
        .select()
        .single();

      if (error) throw error;

      // Handle Point Refund
      if (existing.status !== 'cancelled') {
        await refundPoints(appointment_id as string);
      }

      void AuditService.log({
        action_type: 'BOOKING_CANCELLED',
        actor_id: req.user!.user_id,
        actor_role: 'customer',
        target_id: appointment_id as string,
        target_type: 'appointments',
        details: { previous_status: existing.status, shop_id: existing.shop_id ?? null },
        severity: 'info',
      });

      res.json({ success: true, message: 'Booking cancelled', appointment: data });
    } catch (error: any) {
      console.error('Cancel booking error:', error);
      res.status(500).json({ error: error.message || 'Failed to cancel booking' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// GET /api/bookings/availability/:shop_id
// Fetch available slots for a specific date
// Query params: ?date=YYYY-MM-DD
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/availability/:shop_id',
  authMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { shop_id } = req.params;
      const dateStr = req.query.date as string;
      const serviceId = req.query.service_id as string;

      if (!dateStr || typeof shop_id !== 'string') {
        return res.status(400).json({ error: 'date query parameter and valid shop_id are required' });
      }

      // Fetch service duration if serviceId is provided
      let estimatedDuration = 60;
      if (serviceId) {
        const { data: service } = await supabase
          .from('services')
          .select('estimated_duration_minutes')
          .eq('service_id', serviceId)
          .single();
        if (service) {
          estimatedDuration = service.estimated_duration_minutes;
        }
      }

      const slots = await getAvailableSlots(supabase, (shop_id as string), dateStr, 60, estimatedDuration);
      res.json({ shop_id, date: dateStr, slots });
    } catch (error: any) {
      console.error('Fetch availability error:', error);
      res.status(500).json({ error: 'Failed to fetch availability' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
//  OWNER ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/bookings/shop
// Owner retrieves all bookings for their shop
// Query params: ?status=pending|confirmed|history|all (default: all)
//               ?date=YYYY-MM-DD (filter by date, optional)
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/shop',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) {
        return res.status(404).json({ error: 'No approved shop found' });
      }

      const filter = (req.query.status as string) || 'all';
      const dateFilter = req.query.date as string | undefined;

      let query = supabase
        .from('appointments')
        .select(`
          appointment_id,
          status,
          scheduled_datetime,
          vehicle_type,
          plate_number,
          notes,
          created_at,
          updated_at,
          payment_method,
          points_spent,
          points_to_redeem,
          customer_profile (
            customer_id,
            full_name,
            contact_number,
            profile_image_url
          ),
          services ( service_id, service_name, price, estimated_duration_minutes, reward_points )
        `)

        .eq('shop_id', shop_id)
        .order('scheduled_datetime', { ascending: true });

      // Status filter
      if (filter === 'pending') {
        query = query.in('status', ['booked']);
      } else if (filter === 'confirmed') {
        query = query.in('status', ['confirmed', 'in_progress']);
      } else if (filter === 'history') {
        query = query.in('status', ['completed', 'cancelled', 'no_show']);
      }

      // Date filter
      if (dateFilter) {
        const dayStart = `${dateFilter}T00:00:00.000Z`;
        const dayEnd = `${dateFilter}T23:59:59.999Z`;
        query = query.gte('scheduled_datetime', dayStart).lte('scheduled_datetime', dayEnd);
      }

      const { data, error } = await query;
      if (error) throw error;

      const pending = (data ?? []).filter(a => a.status === 'booked');
      const allConfirmed = (data ?? []).filter(a => ['confirmed', 'in_progress'].includes(a.status));

      // Tag each confirmed appointment with in_queue flag
      const confirmed: any[] = [];
      for (const appt of allConfirmed) {
        const { data: inQueue } = await supabase
          .from('queue')
          .select('queue_id, queue_status, queue_position')
          .eq('appointment_id', appt.appointment_id)
          .in('queue_status', ['waiting', 'called', 'in_service'])
          .maybeSingle();

        (appt as any).in_queue = !!inQueue;
        (appt as any).queue_status = inQueue?.queue_status ?? null;
        (appt as any).queue_position = inQueue?.queue_position ?? null;
        confirmed.push(appt); // show all confirmed, let UI decide what to display
      }
      
      // Fetch walk-ins for history
      const { data: walkinsHistory } = await supabase
        .from('walk_ins')
        .select(`
          walkin_id,
          status,
          created_at,
          customer_name,
          customer_contact,
          plate_number,
          vehicle_type,
          notes,
          services ( service_id, service_name, price, estimated_duration_minutes, reward_points )
        `)
        .eq('shop_id', shop_id)
        .in('status', ['completed', 'cancelled', 'no_show'])
        .order('created_at', { ascending: false });

      // Combine appointment history with walk-in history
      const apptHistory = (data ?? []).filter(a => ['completed', 'cancelled', 'no_show'].includes(a.status));
      
      // Transform walk-ins to look like appointments for UI consistency
      const transformedWalkins = (walkinsHistory ?? []).map(w => ({
        appointment_id: w.walkin_id,
        status: w.status,
        scheduled_datetime: w.created_at, // Use created_at as reference time
        vehicle_type: w.vehicle_type,
        plate_number: w.plate_number,
        notes: w.notes,
        created_at: w.created_at,
        is_walkin: true,
        customer_profile: {
          full_name: w.customer_name,
          contact_number: w.customer_contact
        },
        services: w.services
      }));

      const history = [...apptHistory, ...transformedWalkins].sort((a, b) =>
        new Date(b.scheduled_datetime).getTime() - new Date(a.scheduled_datetime).getTime()
      );

      // Enrich appointment history with the full Service Summary breakdown
      // (base price, discount, points redeemed, points granted, total paid).
      // These are the same numbers the owner saw on the "Service Complete"
      // confirmation dialog, persisted to service_records when the wash ended.
      for (const appt of history) {
        if ((appt as any).is_walkin) continue;
        const { data: queueEntry } = await supabase
          .from('queue')
          .select('queue_id')
          .eq('appointment_id', appt.appointment_id)
          .order('joined_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        let svcRec: any = null;
        if (queueEntry?.queue_id) {
          const { data } = await supabase
            .from('service_records')
            .select('service_record_id, final_amount_paid, discount_amount, points_redeemed, original_price, points_granted, service_end_time, employee_id')
            .eq('queue_id', queueEntry.queue_id)
            .maybeSingle();
          svcRec = data;
        }

        if (svcRec) {
          (appt as any).service_record_id = svcRec.service_record_id;
          (appt as any).final_amount_paid = svcRec.final_amount_paid;
          (appt as any).discount_amount   = svcRec.discount_amount ?? 0;
          (appt as any).points_redeemed   = svcRec.points_redeemed ?? 0;
          (appt as any).original_price    = svcRec.original_price ?? (appt as any).services?.price ?? null;
          (appt as any).points_granted    = svcRec.points_granted ?? 0;
          (appt as any).service_end_time  = svcRec.service_end_time ?? null;
          (appt as any).assigned_staff    = await resolveStaffForBooking(
            queueEntry?.queue_id ?? null,
            (svcRec as any).employee_id ?? null
          );
        } else if (appt.status === 'completed') {
          // No service_records row (e.g. legacy completion or insert skipped
          // because no active employee was available). Compute a self-
          // consistent receipt from the customer-locked points_to_redeem so
          // the owner's "Total Collected" matches Base − Discount.
          const basePrice = Number((appt as any).services?.price) || 0;
          const lockedRedeem = Math.min(Number((appt as any).points_to_redeem) || 0, 100);
          const fallbackDiscount = basePrice * (lockedRedeem / 1000);
          const grantedPoints = Number((appt as any).services?.reward_points) || 1;

          (appt as any).service_record_id = `pending_${appt.appointment_id}`;
          (appt as any).original_price    = basePrice;
          (appt as any).discount_amount   = fallbackDiscount;
          (appt as any).points_redeemed   = lockedRedeem;
          (appt as any).points_granted    = grantedPoints;
          (appt as any).final_amount_paid = Math.max(0, basePrice - fallbackDiscount);
          (appt as any).assigned_staff    = await resolveStaffForBooking(
            queueEntry?.queue_id ?? null,
            null
          );
        }
      }

      res.json({
        shop_id,
        appointments: data ?? [],
        pending,
        confirmed,
        history,
        counts: {
          pending: pending.length,
          confirmed: confirmed.length,
          history: history.length,
          total: (data ?? []).length + transformedWalkins.length,
        },
      });
    } catch (error: any) {
      console.error('Get shop bookings error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch shop bookings' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PATCH /api/bookings/:appointment_id/status
// Owner updates booking status.
// Body: { status: 'confirmed' | 'in_progress' | 'completed' | 'cancelled' }
//
// NOTE: 'no_show' is intentionally NOT a manual transition. No-shows are
// detected automatically by the backend QueueWorker (see queue-worker.ts):
//   • 5 minutes after the scheduled time if the customer has not been
//     checked in / added to the queue.
//   • 5 minutes after a queue entry is "called" if the customer never
//     transitions to in_service (see owner-queue.ts grace-period cleanup).
// Both auto-paths bypass this route and update the appointments table
// directly, so removing 'no_show' from the manual contract here does not
// affect automatic detection.
// ───────────────────────────────────────────────────────────────────────────
router.patch(
  '/:appointment_id/status',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) {
        return res.status(404).json({ error: 'No approved shop found' });
      }

      const { appointment_id } = req.params;
      const { status } = req.body;

      const validStatuses = ['confirmed', 'in_progress', 'completed', 'cancelled'];
      if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({
          error: `status must be one of: ${validStatuses.join(', ')}. ` +
                 `Note: no_show is set automatically by the system, not manually.`,
        });
      }

      // Verify appointment belongs to this shop
      const { data: existing } = await supabase
        .from('appointments')
        .select('appointment_id, status')
        .eq('appointment_id', appointment_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (!existing) {
        return res.status(404).json({ error: 'Booking not found' });
      }

      // Enforce valid status transitions.
      // 'no_show' is reachable only via the auto-detection paths, never via
      // this route — so it appears as a terminal state but never as a target.
      const transitions: Record<string, string[]> = {
        booked: ['confirmed', 'cancelled'],
        confirmed: ['in_progress', 'cancelled'],
        in_progress: ['completed', 'cancelled'],
        completed: [],
        cancelled: [],
        no_show: [],
      };

      const allowed = transitions[existing.status] ?? [];
      if (!allowed.includes(status)) {
        return res.status(409).json({
          error: `Cannot transition from "${existing.status}" to "${status}"`,
        });
      }

      const { data, error } = await supabase
        .from('appointments')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('appointment_id', appointment_id)
        .select(`
          appointment_id,
          customer_id,
          status,
          scheduled_datetime,
          vehicle_type,
          plate_number,
          notes,
          updated_at,
          customer_profile ( customer_id, full_name, contact_number, user_id ),
          shop_profiles ( shop_name ),
          services ( service_id, service_name, price )
        `)
        .single();

      if (error) throw error;

      // ── Handle Point Refund ──
      if (status === 'cancelled' && existing.status !== 'cancelled') {
        await refundPoints(appointment_id as string);
      }

      // ── Auto-add to Queue when Confirmed ──────────────────────────────────
      if (status === 'confirmed') {
        try {
          // Check not already in queue
          const { data: existingQ } = await supabase
            .from('queue')
            .select('queue_id')
            .eq('appointment_id', appointment_id)
            .in('queue_status', ['waiting', 'called', 'in_service'])
            .maybeSingle();

          if (!existingQ) {
            // Get next position
            const { data: lastPos } = await supabase
              .from('queue')
              .select('queue_position')
              .eq('shop_id', shop_id)
              .in('queue_status', ['waiting', 'called', 'in_service'])
              .order('queue_position', { ascending: false })
              .limit(1)
              .maybeSingle();

            const nextPosition = (lastPos?.queue_position ?? 0) + 1;

            await supabase.from('queue').insert({
              shop_id,
              appointment_id,
              queue_position: nextPosition,
              entry_type: 'appointment',
              queue_status: 'waiting',
            });

            console.log(`✅ Auto-added appointment ${appointment_id} to queue at position ${nextPosition}`);
          }
        } catch (qErr) {
          console.error('Auto-queue insert error (non-fatal):', qErr);
        }
      }

      // ── On Direct Completion: ensure a service_record + loyalty points ──
      // The "Complete" button on the bookings list (BookingsManagement) flows
      // through this PATCH. Without the queue's served handler, we lose the
      // financial breakdown (discount / final amount) and never deduct/grant
      // loyalty points — so the customer's history would be missing the
      // Service Summary entirely. Mirror the served-handler logic here so
      // both completion paths produce identical receipts.
      if (status === 'completed' && existing.status !== 'completed') {
        try {
          const { data: apptFull } = await supabase
            .from('appointments')
            .select(`
              appointment_id, customer_id, service_id, points_to_redeem,
              services ( service_id, price, reward_points )
            `)
            .eq('appointment_id', appointment_id)
            .single();

          if (apptFull) {
            const customerId = apptFull.customer_id as string | null;
            const serviceId  = apptFull.service_id  as string | null;
            const service: any = Array.isArray((apptFull as any).services)
              ? (apptFull as any).services[0]
              : (apptFull as any).services;

            const originalPrice = Number(service?.price) || 0;
            const servicePoints = Number(service?.reward_points) || 1;
            let pointsRedeemed  = Number((apptFull as any).points_to_redeem) || 0;

            const { data: shopSettings } = await supabase
              .from('shop_profiles')
              .select('grants_reward_points, accepts_point_redemption')
              .eq('shop_id', shop_id)
              .maybeSingle();

            const pointsGranted = (shopSettings?.grants_reward_points === false) ? 0 : servicePoints;
            let discountAmount  = 0;

            // Lock-in the customer's redemption (10 pts = 1%, capped at 100 pts / 10%)
            if (shopSettings?.accepts_point_redemption !== false && customerId && pointsRedeemed > 0) {
              const { data: rewards } = await supabase
                .from('rewards')
                .select('current_balance')
                .eq('customer_id', customerId)
                .maybeSingle();
              const balance = Number(rewards?.current_balance) || 0;
              const finalRedeem = Math.min(balance, pointsRedeemed, 100);
              discountAmount = originalPrice * (finalRedeem / 1000);
              pointsRedeemed = finalRedeem;
            } else {
              pointsRedeemed = 0;
            }
            const finalPaid = Math.max(0, originalPrice - discountAmount);

            // Re-use the latest queue entry (if any) so the service_record links
            // back to the same wash and the Today/Productivity panels stay correct.
            const { data: queueEntry } = await supabase
              .from('queue')
              .select('queue_id, queue_status, joined_at, employee_id, assigned_staff_ids')
              .eq('appointment_id', appointment_id)
              .order('joined_at', { ascending: false })
              .limit(1)
              .maybeSingle();

            // Pick an employee to credit (primary → first on-site → any active)
            let actualEmployeeId: string | null = (queueEntry as any)?.employee_id ?? null;
            const assigned = (queueEntry as any)?.assigned_staff_ids;
            if (!actualEmployeeId && Array.isArray(assigned) && assigned.length > 0) {
              actualEmployeeId = String(assigned[0]);
            }
            if (!actualEmployeeId) {
              const { data: anyEmp } = await supabase
                .from('employees')
                .select('employee_id')
                .eq('shop_id', shop_id)
                .eq('is_active', true)
                .limit(1)
                .maybeSingle();
              actualEmployeeId = (anyEmp as any)?.employee_id ?? null;
            }

            // Idempotency: if the queue's served handler already created a
            // service_record for this wash, don't insert a duplicate.
            let svcRecordExists = false;
            if (queueEntry?.queue_id) {
              const { data: existingSvc } = await supabase
                .from('service_records')
                .select('service_record_id')
                .eq('queue_id', queueEntry.queue_id)
                .maybeSingle();
              svcRecordExists = !!existingSvc;
            }

            if (!svcRecordExists && serviceId && actualEmployeeId) {
              await supabase
                .from('service_records')
                .insert({
                  queue_id: queueEntry?.queue_id ?? null,
                  shop_id,
                  customer_id: customerId,
                  walkin_id: null,
                  service_id: serviceId,
                  employee_id: actualEmployeeId,
                  service_start_time: queueEntry?.joined_at ?? new Date().toISOString(),
                  service_end_time: new Date().toISOString(),
                  final_status: 'completed',
                  points_granted: pointsGranted,
                  original_price: originalPrice,
                  points_redeemed: pointsRedeemed,
                  discount_amount: discountAmount,
                  final_amount_paid: finalPaid,
                });

              // Sync the customer's reward balance (deduct redeemed, add granted)
              if (customerId && (pointsRedeemed > 0 || pointsGranted > 0)) {
                const { data: existingRewards } = await supabase
                  .from('rewards')
                  .select('reward_id, current_balance, total_points_earned, total_points_redeemed')
                  .eq('customer_id', customerId)
                  .maybeSingle();

                if (existingRewards) {
                  await supabase
                    .from('rewards')
                    .update({
                      current_balance: Math.max(0,
                        (existingRewards.current_balance ?? 0) - pointsRedeemed + pointsGranted),
                      total_points_earned: (existingRewards.total_points_earned ?? 0) + pointsGranted,
                      total_points_redeemed: (existingRewards.total_points_redeemed ?? 0) + pointsRedeemed,
                      last_updated: new Date().toISOString(),
                    })
                    .eq('reward_id', existingRewards.reward_id);
                } else if (pointsGranted > 0) {
                  await supabase
                    .from('rewards')
                    .insert({
                      customer_id: customerId,
                      current_balance: pointsGranted,
                      total_points_earned: pointsGranted,
                      total_points_redeemed: 0,
                    });
                }
              }
            }

            // Keep the queue entry consistent with the appointment terminal state.
            if (queueEntry?.queue_id && queueEntry.queue_status !== 'served') {
              await supabase
                .from('queue')
                .update({
                  queue_status: 'served',
                  left_queue_at: new Date().toISOString(),
                })
                .eq('queue_id', queueEntry.queue_id);
            }
          }
        } catch (compErr) {
          console.error('Direct completion enrichment error (non-fatal):', compErr);
        }
      }

      // ── Send Notification ──
      const customerUserId = (data.customer_profile as any)?.user_id;
      if (customerUserId) {
        const shopName = (data.shop_profiles as any)?.shop_name || 'The Car Wash';
        let title = '';
        let body = '';

        if (status === 'confirmed') {
          title = 'Booking confirmed';
          body = `Your appointment at ${shopName} has been confirmed. You are now in the queue.`;
        } else if (status === 'cancelled') {
          title = 'Booking cancelled';
          body = `Your appointment at ${shopName} has been cancelled.`;
        } else if (status === 'no_show') {
          title = 'Missed appointment';
          body = `You were marked as a no-show at ${shopName}.`;
        } else if (status === 'in_progress') {
          title = 'Service in progress';
          body = `Your appointment at ${shopName} is now in service.`;
        } else if (status === 'completed') {
          title = 'Booking completed';
          body = `Your appointment at ${shopName} has been completed. View the receipt for details.`;
        }

        if (title) {
          await createNotification(customerUserId, title, body, 'appointment');
        }
      }

      // ── Audit log: terminal status transitions worth tracking
      if (status === 'completed' && existing.status !== 'completed') {
        void AuditService.log({
          action_type: 'BOOKING_COMPLETED',
          actor_id: req.user!.user_id,
          actor_role: 'owner',
          target_id: appointment_id as string,
          target_type: 'appointments',
          details: { shop_id, previous_status: existing.status },
          severity: 'info',
        });
      } else if (status === 'cancelled' && existing.status !== 'cancelled') {
        void AuditService.log({
          action_type: 'BOOKING_CANCELLED',
          actor_id: req.user!.user_id,
          actor_role: 'owner',
          target_id: appointment_id as string,
          target_type: 'appointments',
          details: { shop_id, previous_status: existing.status, by: 'owner' },
          severity: 'info',
        });
      }

      res.json({ success: true, appointment: data });

    } catch (error: any) {
      console.error('Update booking status error:', error);
      res.status(500).json({ error: error.message || 'Failed to update booking status' });
    }
  }
);

export default router;
