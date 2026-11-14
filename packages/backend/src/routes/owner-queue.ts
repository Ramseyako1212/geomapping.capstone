import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { updateEmployeeProductivity } from './owner-staff';
import { createNotification } from './notifications';
import { normalizePhilippinePhone } from '../utils/phone';
import {
  assignBayForInterval,
  ensureShopBaysSynced,
  getAvailableBaysForWindow,
  getBayStatusBoard,
  getShopBaySettings,
  holdEndForJob,
  isExclusionViolation,
  withShopBayLock,
} from '../utils/bay-scheduling';
import { parseShopLocalDateTime, getShopQueueCapacity } from '../utils/shop-hours';
import { applyGlobalServiceRewards, capRedeemAmount, refundGlobalPoints } from '../utils/global-rewards';
import {
  getShopWalletBalance,
  getShopLoyaltyRules,
  computeRedeemDiscount,
} from '../utils/shop-rewards';
import { AuditService } from '../services/audit';
import {
  resolveServicePricingAndDuration,
  parseServiceCatalog,
} from '../utils/service-catalog';
import { enrichAppointmentWithMultiServices } from './bookings';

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

const MAX_ASSIGNED_STAFF_PER_QUEUE = 5;

/** Normalize and validate employee UUIDs against this shop's active staff. */
async function validateAssignedStaffIds(
  shop_id: string,
  ids: unknown
): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  if (ids === undefined || ids === null) {
    return { ok: true, ids: [] };
  }
  if (!Array.isArray(ids)) {
    return { ok: false, error: 'assigned_staff_ids must be an array of employee UUIDs' };
  }
  const raw = [...new Set(ids.map((x) => String(x).trim()).filter(Boolean))];
  if (raw.length > MAX_ASSIGNED_STAFF_PER_QUEUE) {
    return {
      ok: false,
      error: `At most ${MAX_ASSIGNED_STAFF_PER_QUEUE} staff members may be assigned per service`,
    };
  }
  if (raw.length === 0) {
    return { ok: true, ids: [] };
  }
  const { data: emps, error } = await supabase
    .from('employees')
    .select('employee_id')
    .eq('shop_id', shop_id)
    .eq('is_active', true)
    .in('employee_id', raw);
  if (error) return { ok: false, error: error.message };
  const valid = new Set((emps ?? []).map((e: { employee_id: string }) => e.employee_id));
  for (const id of raw) {
    if (!valid.has(id)) {
      return { ok: false, error: `Invalid or inactive employee for this shop: ${id}` };
    }
  }
  return { ok: true, ids: raw };
}

export function parseStaffIdsFromRow(row: { assigned_staff_ids?: unknown }): string[] {
  const v = row.assigned_staff_ids;
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string') {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** In-memory cache for live service start timestamps keyed by queue_id. */
export const serviceStartTimes = new Map<string, string>();

/** Resolve duration, live elapsed seconds, remaining seconds, and overdue status. */
export function resolveQueueTiming(entry: any): any {
  if (!entry) return null;
  const status = entry.queue_status;
  const isOngoing = status === 'in_service' || status === 'drying';

  // 1. Calculate estimated duration minutes
  let estDuration = 30;
  if (entry.appointments) {
    if (Array.isArray(entry.appointments.services_list) && entry.appointments.services_list.length > 0) {
      estDuration = entry.appointments.services_list.reduce(
        (sum: number, s: any) => sum + (Number(s.duration_minutes || s.estimated_duration_minutes) || 30),
        0
      );
    } else if (entry.appointments.services?.estimated_duration_minutes) {
      estDuration = Number(entry.appointments.services.estimated_duration_minutes) || 30;
    }
  } else if (entry.walk_ins?.services?.estimated_duration_minutes) {
    estDuration = Number(entry.walk_ins.services.estimated_duration_minutes) || 30;
  }

  // 2. Resolve service_started_at
  let startedAt: string | null = null;
  if (isOngoing) {
    startedAt = serviceStartTimes.get(entry.queue_id) || null;
    if (!startedAt) {
      const notes = (entry.appointments?.notes || entry.walk_ins?.notes || '') as string;
      const match = notes.match(/\[service_started_at:([^\]]+)\]/);
      if (match && match[1]) {
        startedAt = match[1];
      } else if (entry.appointments?.updated_at && status === 'in_service') {
        startedAt = entry.appointments.updated_at;
      } else {
        startedAt = entry.joined_at || new Date().toISOString();
      }
      if (startedAt) {
        serviceStartTimes.set(entry.queue_id, startedAt);
      }
    }
  }

  if (startedAt && isOngoing) {
    const startMs = new Date(startedAt).getTime();
    const estCompletionMs = startMs + estDuration * 60 * 1000;
    const nowMs = Date.now();
    const elapsedSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));
    const remainingSeconds = Math.floor((estCompletionMs - nowMs) / 1000);
    const isOverdue = remainingSeconds <= 0;
    const estCompletionIso = new Date(estCompletionMs).toISOString();

    entry.service_started_at = startedAt;
    entry.estimated_duration_minutes = estDuration;
    entry.estimated_completion_at = estCompletionIso;
    entry.elapsed_seconds = elapsedSeconds;
    entry.remaining_seconds = remainingSeconds;
    entry.is_overdue = isOverdue;
    entry.overdue_seconds = isOverdue ? Math.abs(remainingSeconds) : 0;
    entry.timing_status = isOverdue ? 'overdue' : 'on_schedule';
  } else {
    entry.service_started_at = null;
    entry.estimated_duration_minutes = estDuration;
    entry.estimated_completion_at = null;
    entry.elapsed_seconds = 0;
    entry.remaining_seconds = estDuration * 60;
    entry.is_overdue = false;
    entry.overdue_seconds = 0;
    entry.timing_status = 'not_started';
  }

  entry.timing = {
    service_started_at: entry.service_started_at,
    estimated_duration_minutes: entry.estimated_duration_minutes,
    estimated_completion_at: entry.estimated_completion_at,
    elapsed_seconds: entry.elapsed_seconds,
    remaining_seconds: entry.remaining_seconds,
    is_overdue: entry.is_overdue,
    overdue_seconds: entry.overdue_seconds,
    timing_status: entry.timing_status,
  };

  return entry.timing;
}

/** Check if any requested staff members are currently occupied with an ongoing service. */
export async function checkStaffConflicts(
  shop_id: string,
  requested_staff_ids: string[],
  current_queue_id?: string
): Promise<{
  ok: boolean;
  conflict_staff_id?: string;
  conflict_staff_name?: string;
  conflict_vehicle?: string;
  message?: string;
}> {
  if (!requested_staff_ids || requested_staff_ids.length === 0) {
    return { ok: true };
  }

  const staffSet = new Set(requested_staff_ids);

  // 1. Check all active queue items in shop that are in_service or drying
  const { data: activeQueue, error } = await supabase
    .from('queue')
    .select(`
      queue_id,
      queue_status,
      employee_id,
      assigned_staff_ids,
      appointments (
        plate_number,
        vehicle_type,
        vehicle_model,
        vehicle_color,
        customer_profile ( full_name ),
        services ( service_name )
      ),
      walk_ins (
        plate_number,
        vehicle_type,
        vehicle_model,
        vehicle_color,
        customer_name,
        services ( service_name )
      )
    `)
    .eq('shop_id', shop_id)
    .in('queue_status', ['in_service', 'drying']);

  if (error) {
    console.error('Error fetching active queue for conflict check:', error);
  } else if (activeQueue && activeQueue.length > 0) {
    for (const row of activeQueue) {
      if (current_queue_id && row.queue_id === current_queue_id) continue;

      const rowStaffIds = [
        ...parseStaffIdsFromRow(row),
        ...(row.employee_id ? [String(row.employee_id)] : []),
      ];

      const clashId = rowStaffIds.find((id) => staffSet.has(id));
      if (clashId) {
        const { data: emp } = await supabase
          .from('employees')
          .select('full_name')
          .eq('employee_id', clashId)
          .maybeSingle();

        const staffName = emp?.full_name || 'Staff member';
        const plate =
          (row.appointments as any)?.plate_number ||
          (row.walk_ins as any)?.plate_number ||
          'ongoing vehicle';
        const model =
          (row.appointments as any)?.vehicle_model ||
          (row.appointments as any)?.vehicle_type ||
          (row.walk_ins as any)?.vehicle_type ||
          '';
        const vehicleDesc = model ? `${plate} (${model})` : plate;
        const serviceName =
          (row.appointments as any)?.services?.service_name ||
          (row.walk_ins as any)?.services?.service_name ||
          'service';

        return {
          ok: false,
          conflict_staff_id: clashId,
          conflict_staff_name: staffName,
          conflict_vehicle: vehicleDesc,
          message: `Staff member "${staffName}" is currently busy with ${serviceName} on vehicle ${vehicleDesc}. Overlapping staff assignments are not allowed.`,
        };
      }
    }
  }

  // 2. Check employees table assigned_task
  const { data: busyEmps } = await supabase
    .from('employees')
    .select('employee_id, full_name, assigned_task')
    .eq('shop_id', shop_id)
    .in('employee_id', requested_staff_ids)
    .not('assigned_task', 'is', null);

  if (busyEmps && busyEmps.length > 0) {
    for (const be of busyEmps) {
      if (current_queue_id && be.assigned_task === current_queue_id) continue;
      // verify if assigned_task is still in an active queue entry
      const { data: qTask } = await supabase
        .from('queue')
        .select(`
          queue_id,
          queue_status,
          appointments ( plate_number ),
          walk_ins ( plate_number )
        `)
        .eq('queue_id', be.assigned_task)
        .in('queue_status', ['in_service', 'drying'])
        .maybeSingle();

      if (qTask) {
        const plate =
          (qTask.appointments as any)?.plate_number ||
          (qTask.walk_ins as any)?.plate_number ||
          'ongoing vehicle';
        return {
          ok: false,
          conflict_staff_id: be.employee_id,
          conflict_staff_name: be.full_name,
          conflict_vehicle: plate,
          message: `Staff member "${be.full_name}" is currently busy with an ongoing service on vehicle ${plate}. Overlapping staff assignments are not allowed.`,
        };
      }
    }
  }

  return { ok: true };
}

/** Attach `assigned_staff` (id, full_name, position) in queue order for each row. */
async function enrichQueueAssignedStaff(shop_id: string, rows: any[] | null): Promise<void> {
  if (!rows?.length) return;
  for (const row of rows) {
    const ids = parseStaffIdsFromRow(row);
    row.assigned_staff = [];
    if (!ids.length) continue;
    const { data: emps, error } = await supabase
      .from('employees')
      .select('employee_id, full_name, position')
      .eq('shop_id', shop_id)
      .in('employee_id', ids);
    if (error) {
      console.warn('enrichQueueAssignedStaff:', error.message);
      continue;
    }
    const byId = new Map((emps ?? []).map((e: any) => [e.employee_id, e]));
    row.assigned_staff = ids.map((id) => byId.get(id)).filter(Boolean);
  }
}

// ── Helper: cleanup expired queue entries ──
//
// NOTE: The previous implementation had a "called → grace period → abandoned"
// cleanup that auto-marked any entry stuck in 'called' for 5+ minutes as a
// no-show. That logic was removed when 'called' was repurposed to mean
// "On Site" (customer is physically present at the shop). A customer who has
// already arrived should NEVER be auto-abandoned just because the owner takes
// a few extra minutes to start the wash.
//
// The remaining cleanup below ("ghost appointments") only handles
// appointments that were never checked in at all — i.e. the customer never
// showed up. That mechanism is correct and stays.
async function cleanupExpiredQueueEntries(shop_id: string): Promise<void> {
  try {
    const now = new Date().toISOString();

    // AUTO-CANCEL GHOST APPOINTMENTS
    // Only purge appointments that genuinely never showed up, never communicated,
    // and are not part of an active multi-vehicle group or in-service queue.
    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();

    const { data: ghosts } = await supabase
      .from('appointments')
      .select('appointment_id, notes, scheduled_datetime, customer_id')
      .eq('shop_id', shop_id)
      .in('status', ['booked', 'confirmed'])
      .lt('scheduled_datetime', fifteenMinsAgo);

    if (ghosts && ghosts.length > 0) {
      for (const ghost of ghosts) {
        const notesStr = String(ghost.notes || '');

        // 1. Never purge if customer has already communicated or checked in
        const isArrived = /\[ArrivalStatus:\s*arrived\]/i.test(notesStr);
        const isOnTheWay = /\[ArrivalStatus:\s*on_the_way\]/i.test(notesStr);
        const isRunningLate = /\[ArrivalStatus:\s*running_late\]/i.test(notesStr);
        const isLateApproved = /\[LatenessException:\s*approved\]/i.test(notesStr);

        if (isArrived || isOnTheWay || isRunningLate || isLateApproved) {
          continue;
        }

        // 2. Multi-car booking protection: Never purge a vehicle if any sibling in the group is active/arrived
        const groupMatch = notesStr.match(/\[Group:\s*([a-f0-9\-]+)\]/i);
        if (groupMatch) {
          const groupId = groupMatch[1];
          const { data: siblings } = await supabase
            .from('appointments')
            .select('appointment_id, status, notes')
            .eq('shop_id', shop_id)
            .ilike('notes', `%[Group: ${groupId}]%`)
            .neq('appointment_id', ghost.appointment_id);

          const anySiblingActive = siblings?.some((s: any) => {
            const sNotes = String(s.notes || '');
            return (
              ['in_progress', 'completed', 'done'].includes(s.status) ||
              /\[ArrivalStatus:\s*arrived\]/i.test(sNotes)
            );
          });

          if (anySiblingActive) {
            continue;
          }
        }

        // 3. Queue state check: Never purge if entry has been called, in_service, drying, or served
        const { data: inQueue } = await supabase
          .from('queue')
          .select('queue_id, queue_status')
          .eq('appointment_id', ghost.appointment_id)
          .in('queue_status', ['called', 'in_service', 'drying', 'served'])
          .maybeSingle();

        if (inQueue) {
          continue;
        }

        // 4. Truly unarrived ghost appointment: mark as no_show
        const { data: userLink } = await supabase
          .from('appointments')
          .select('customer_profile(user_id)')
          .eq('appointment_id', ghost.appointment_id)
          .single();
        
        const targetUserId = (userLink?.customer_profile as any)?.user_id;

        await supabase
          .from('appointments')
          .update({ status: 'no_show', updated_at: now })
          .eq('appointment_id', ghost.appointment_id);

        await supabase
          .from('queue')
          .update({
            queue_status: 'abandoned',
            left_queue_at: now,
            grace_period_ends_at: null,
          })
          .eq('appointment_id', ghost.appointment_id)
          .eq('queue_status', 'waiting');
        
        if (targetUserId) {
          await createNotification(
            targetUserId,
            'Missed appointment',
            'You did not arrive for your scheduled booking. This appointment was marked as a no-show.',
            'appointment',
            'customer'
          );
        }
      }
      console.log(`👻 Cleaned up inactive appointments for shop ${shop_id}`);
    }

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
            bay_id,
            vehicle_type,
            vehicle_model,
            vehicle_color,
            plate_number,
            payment_method,
            points_spent,
            points_to_redeem,
            notes,
            customer_profile (
              full_name,
              contact_number
            ),
            services ( service_name, price, estimated_duration_minutes, reward_points ),
            shop_bays ( bay_id, bay_number, label )
          ),
          walk_ins (
            walkin_id,
            customer_name,
            customer_contact,
            plate_number,
            vehicle_type,
            vehicle_model,
            vehicle_color,
            status,
            notes,
            service_id,
            bay_id,
            scheduled_start,
            entry_datetime,
            services ( service_name, price, estimated_duration_minutes, reward_points ),
            shop_bays ( bay_id, bay_number, label )
          )
        `)

        .eq('shop_id', shop_id)
        .order('queue_position', { ascending: true });

      if (statusFilter) {
        query = query.eq('queue_status', statusFilter);
      }

      const { data, error } = await query;
      if (error) throw error;

      if (Array.isArray(data)) {
        for (const row of data) {
          if (row.appointments) {
            enrichAppointmentWithMultiServices(row.appointments);
          }
          resolveQueueTiming(row);
        }
      }

      await enrichQueueAssignedStaff(shop_id, data);

      // ── Also fetch PENDING appointments (booked status) ──────────────────
      const { data: pending, error: pendingErr } = await supabase
        .from('appointments')
        .select(`
          appointment_id,
          scheduled_datetime,
          status,
          plate_number,
          vehicle_type,
          notes,
          customer_profile (
            full_name,
            contact_number
          ),
          services ( service_name, price, estimated_duration_minutes )
        `)
        .eq('shop_id', shop_id)
        .eq('status', 'booked')
        .order('scheduled_datetime', { ascending: true });

      if (pendingErr) throw pendingErr;

      if (Array.isArray(pending)) {
        for (const appt of pending) {
          enrichAppointmentWithMultiServices(appt);
        }
      }

      const bayBoard = await getBayStatusBoard(supabase, shop_id);

      console.log('--- GET /api/owner/queue RESPONSE ---');
      console.log('shop_id:', shop_id);
      console.log('queue length:', data?.length);
      console.log('pending length:', pending?.length);
      console.log('---------------------------------------');

      res.json({ 
        shop_id, 
        queue: data,
        pending: pending ?? [],
        bay_status: bayBoard.bays,
        washing_bays: bayBoard.washing_bays,
        buffer_minutes: bayBoard.buffer_minutes,
      });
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
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
        .maybeSingle();

      if (existing) return res.status(409).json({ error: 'Customer is already in the queue' });

      // 3. Get next position
      const { data: lastInQueue } = await supabase
        .from('queue')
        .select('queue_position')
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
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

      void AuditService.logActivity(req.user!.user_id, 'owner', 'CUSTOMER_CHECKED_IN', {
        targetId: appointment_id,
        targetType: 'appointments',
        details: { shop_id, queue_id: queueEntry.queue_id, queue_position: nextPosition },
      });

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
        vehicle_size,
        vehicle_model,
        vehicle_color,
        service_id,
        notes,
        bay_id: requestedBayId,
        scheduled_start: scheduledStartRaw,
        force = false, // Owner can override a warning conflict
      } = req.body;

      if (!customer_name || !service_id) {
        return res.status(400).json({ error: 'customer_name and service_id are required' });
      }

      // ── Normalize inputs ─────────────────────────────────────────────
      const cleanName = String(customer_name).trim();
      let cleanPlate = plate_number ? String(plate_number).trim().toUpperCase().replace(/\s+/g, ' ') : '';
      if (cleanPlate) {
        const m1 = cleanPlate.match(/^([A-Z]{3})([0-9]{3,4})$/);
        if (m1) cleanPlate = `${m1[1]} ${m1[2]}`;
        const m2 = cleanPlate.match(/^([0-9]{3})([A-Z]{2,3})$/);
        if (m2) cleanPlate = `${m2[1]} ${m2[2]}`;
        const m3 = cleanPlate.match(/^([A-Z]{2})([0-9]{4,5})$/);
        if (m3) cleanPlate = `${m3[1]} ${m3[2]}`;
      }
      const cleanVehicle = vehicle_type ? String(vehicle_type).trim() : '';
      const cleanModel = vehicle_model ? String(vehicle_model).trim() : null;
      const cleanColor = vehicle_color ? String(vehicle_color).trim() : null;
      const cleanNotes = notes ? String(notes).trim() : '';

      // walk_ins.customer_contact has a CHECK regex ^\+639\d{9}$ — anything
      // that doesn't match (including bare "+63" sent by the mobile form when
      // the field is left blank) must be stored as NULL or the insert blows up.
      const rawContact = customer_contact ? String(customer_contact).trim() : '';
      let cleanContact: string | null = null;
      if (rawContact) {
        cleanContact = normalizePhilippinePhone(rawContact);
        if (!cleanContact) {
          return res.status(400).json({
            error: 'Invalid Philippine mobile phone format. Please enter a valid 11-digit mobile number (e.g., 09171234567 or +639171234567).',
          });
        }
      }

      // ── Step 0.1: Recovery — only run when plate is provided (name alone
      // is not unique enough; empty plate would match every plateless row). ──
      if (cleanPlate) {
        const { data: recoveredWalkin } = await supabase
          .from('walk_ins')
          .select(`
            walkin_id,
            queue ( queue_id, queue_status )
          `)
          .eq('shop_id', shop_id)
          .eq('customer_name', cleanName)
          .eq('plate_number', cleanPlate)
          .eq('status', 'waiting')
          .maybeSingle();

        const activeQueue = (recoveredWalkin as any)?.queue?.filter((q: any) =>
          ['waiting', 'called', 'in_service', 'drying'].includes(q.queue_status)
        );
        if (activeQueue && activeQueue.length > 0) {
          return res.status(400).json({
            error: 'This customer with the same plate number is already in the queue.',
          });
        }
      }

      // ── Step 1: Fetch the selected service's duration ──
      const { data: service, error: serviceErr } = await supabase
        .from('services')
        .select('service_id, service_name, price, estimated_duration_minutes, service_description')
        .eq('service_id', service_id)
        .eq('shop_id', shop_id)
        .eq('is_active', true)
        .maybeSingle();

      if (serviceErr) throw serviceErr;
      if (!service) return res.status(404).json({ error: 'Service not found or inactive' });

      const {
        price: effectivePrice,
        duration_minutes: serviceDuration,
        vehicle_size: resolvedVehicleSize,
      } = resolveServicePricingAndDuration(service, vehicle_size, vehicle_type);

      const walkinStart = scheduledStartRaw
        ? parseShopLocalDateTime(String(scheduledStartRaw))
        : new Date();
      if (Number.isNaN(walkinStart.getTime())) {
        return res.status(400).json({ error: 'Invalid scheduled_start datetime' });
      }

      const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shop_id);

      const bayRows = await ensureShopBaysSynced(supabase, shop_id, washingBays);

      const availableBays = await getAvailableBaysForWindow(
        supabase,
        shop_id,
        walkinStart,
        serviceDuration
      );

      const isBayAvailable = requestedBayId
        ? availableBays.some((b: any) => b.bay_id === requestedBayId)
        : availableBays.length > 0;

      // ── Step 2: Fetch shop's washing bays (concurrency limit) ──
      const { data: shopProfile } = await supabase
        .from('shop_profiles')
        .select('queue_capacity, washing_bays')
        .eq('shop_id', shop_id)
        .maybeSingle();

      const washingBaysLegacy = shopProfile?.washing_bays ?? washingBays;

      // ── Step 3: Calculate the walk-in's impact window ──
      const now = walkinStart;
      const walkinEnd = new Date(now.getTime() + (serviceDuration + bufferMinutes) * 60000);

      // ── Step 4: Count active bays (currently in-service) ──
      const { data: inServiceQueue } = await supabase
        .from('queue')
        .select(`
          queue_id,
          appointments ( scheduled_datetime, services ( estimated_duration_minutes ) ),
          walk_ins ( services ( estimated_duration_minutes ) )
        `)
        .eq('shop_id', shop_id)
        .eq('queue_status', 'in_service');

      let baysOccupied = 0;
      for (const entry of (inServiceQueue ?? [])) {
        const duration = (entry as any).appointments?.services?.estimated_duration_minutes
          ?? (entry as any).walk_ins?.services?.estimated_duration_minutes
          ?? 60;
        // Assume in-service started at most `duration` minutes ago — conservative overlap
        baysOccupied++;
      }

      // ── Step 5: Check confirmed appointments that overlap our window.
      // We look back 3h to also catch appointments that started before now
      // but, given their service duration, are still expected to be running.
      const lookbackStart = new Date(now.getTime() - 3 * 60 * 60 * 1000);
      const { data: candidateAppts } = await supabase
        .from('appointments')
        .select('appointment_id, scheduled_datetime, status, services ( service_name, estimated_duration_minutes )')
        .eq('shop_id', shop_id)
        .in('status', ['confirmed', 'booked'])
        .gte('scheduled_datetime', lookbackStart.toISOString())
        .lte('scheduled_datetime', walkinEnd.toISOString())
        .order('scheduled_datetime', { ascending: true });

      // Filter to appointments whose [scheduled, scheduled+duration] window
      // actually intersects [now, walkinEnd].
      const upcomingDuringWindow = (candidateAppts ?? []).filter((a: any) => {
        const start = new Date(a.scheduled_datetime).getTime();
        const duration = a.services?.estimated_duration_minutes ?? 60;
        const end = start + duration * 60000;
        return end > now.getTime() && start < walkinEnd.getTime();
      });

      // ── Step 6: Determine if adding this walk-in exceeds capacity ──
      const projectedOccupancy = baysOccupied + 1; // +1 for this walk-in
      const hasConflict =
        (bayRows.length > 0 && !isBayAvailable) ||
        projectedOccupancy > washingBaysLegacy ||
        upcomingDuringWindow.length > 0;

      // Format the conflict warning message
      let conflictWarning: string | null = null;
      if (hasConflict && !force) {
        if (upcomingDuringWindow.length > 0) {
          const first = upcomingDuringWindow[0];
          const apptTime = new Date(first.scheduled_datetime);
          const hh = apptTime.getHours().toString().padStart(2, '0');
          const mm = apptTime.getMinutes().toString().padStart(2, '0');
          const ampm = apptTime.getHours() >= 12 ? 'PM' : 'AM';
          const h12 = apptTime.getHours() % 12 || 12;
          conflictWarning = `This walk-in (${serviceDuration} mins) overlaps with a confirmed appointment at ${h12}:${mm} ${ampm}. The appointment may be delayed.`;
        } else {
          conflictWarning = `All ${washingBaysLegacy} washing bay(s) are currently occupied. Adding this walk-in may cause delays.`;
        }

        // Return warning WITHOUT creating the walk-in — let the owner confirm
        return res.status(409).json({
          conflict: true,
          conflict_warning: conflictWarning,
          bays_in_use: baysOccupied,
          washing_bays: washingBaysLegacy,
          available_bays: availableBays,
          conflicting_appointments: upcomingDuringWindow.map((a: any) => ({
            appointment_id: a.appointment_id,
            scheduled_datetime: a.scheduled_datetime,
            service_name: a.services?.service_name,
          })),
        });
      }

      // ── Step 7: Check total queue capacity ──
      const { count: activeCount } = await supabase
        .from('queue')
        .select('*', { count: 'exact', head: true })
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying']);

      if ((activeCount ?? 0) >= getShopQueueCapacity(shopProfile)) {
        return res.status(409).json({ error: 'Queue is full' });
      }

      const { data: lastInQueue } = await supabase
        .from('queue')
        .select('queue_position')
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
        .order('queue_position', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextPosition = (lastInQueue?.queue_position ?? 0) + 1;

      // ── Step 8: Get owner_id ──
      const { data: ownerProfile } = await supabase
        .from('owner_profile')
        .select('owner_id')
        .eq('user_id', user_id)
        .maybeSingle();

      if (!ownerProfile) return res.status(404).json({ error: 'Owner profile not found' });

      const bayHoldEnd = holdEndForJob(walkinStart, serviceDuration, bufferMinutes);
      let walkin: any = null;
      try {
        walkin = await withShopBayLock(shop_id, async () => {
          const lockedBayId = await assignBayForInterval(
            supabase,
            shop_id,
            walkinStart,
            serviceDuration,
            {
              preferredBayId: requestedBayId ?? null,
              requirePreferred: Boolean(requestedBayId),
            }
          );
          if (bayRows.length > 0 && !lockedBayId && !force) {
            const err: any = new Error('No washing bay is available for this time.');
            err.status = 409;
            throw err;
          }

          const payload: Record<string, unknown> = {
            owner_id: ownerProfile.owner_id,
            shop_id,
            service_id,
            customer_name: cleanName,
            customer_contact: cleanContact,
            plate_number: cleanPlate || null,
            vehicle_type: cleanVehicle || null,
            status: 'waiting',
            notes: cleanNotes
              ? `${cleanNotes} [Size: ${resolvedVehicleSize}]`
              : `[Size: ${resolvedVehicleSize}]`,
            scheduled_start: walkinStart.toISOString(),
            ...(lockedBayId
              ? { bay_id: lockedBayId, bay_hold_end: bayHoldEnd.toISOString() }
              : {}),
          };

          const selectCols = `*, shop_bays ( bay_id, bay_number, label )`;
          let { data, error: walkinErr } = await supabase
            .from('walk_ins')
            .insert(payload)
            .select(selectCols)
            .single();
          if (walkinErr && String(walkinErr.message || '').toLowerCase().includes('bay_hold_end')) {
            const { bay_hold_end: _ignored, ...withoutHold } = payload;
            ({ data, error: walkinErr } = await supabase
              .from('walk_ins')
              .insert(withoutHold)
              .select(selectCols)
              .single());
          }
          if (walkinErr) {
            if (isExclusionViolation(walkinErr)) {
              const err: any = new Error(
                'That bay was just taken. Please pick another bay or wait a moment.'
              );
              err.status = 409;
              throw err;
            }
            throw walkinErr;
          }
          return data;
        });
      } catch (lockErr: any) {
        if (lockErr?.status === 409) {
          return res.status(409).json({ error: lockErr.message });
        }
        throw lockErr;
      }

      // ── Step 10: Add to queue ──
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

      void AuditService.logActivity(user_id, 'owner', 'WALKIN_ADDED', {
        targetId: walkin.walkin_id,
        targetType: 'walk_ins',
        details: {
          shop_id,
          customer_name: cleanName,
          queue_position: nextPosition,
          service_id,
        },
      });

      res.status(201).json({
        success: true,
        walkin,
        queue_entry: queueEntry,
        queue_position: nextPosition,
        conflict_warning: force && hasConflict
          ? 'Walk-in added despite conflict. Monitor appointment delays.'
          : null,
      });
    } catch (error: any) {
      console.error('Create walk-in error:', error);
      res.status(500).json({ error: error.message || 'Failed to create walk-in' });
    }
  }
);


// ═══════════════════════════════════════════════════════════════════════════
// PATCH /api/owner/queue/:queue_id/assigned-staff
// Update assigned staff (up to 5 employees) while queue_status is 'called', 'in_service', or 'drying'.
// Does not change queue_status. Enforces conflict checks to prevent double-booking.
// ═══════════════════════════════════════════════════════════════════════════
router.patch(
  '/:queue_id/assigned-staff',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const queue_id = req.params.queue_id as string;
      const { assigned_staff_ids } = req.body;

      const { data: entry, error: fetchErr } = await supabase
        .from('queue')
        .select(`
          *,
          appointments (
            appointment_id,
            scheduled_datetime,
            status,
            customer_id,
            service_id,
            bay_id,
            vehicle_type,
            plate_number,
            vehicle_model,
            vehicle_color,
            notes,
            customer_profile ( full_name, contact_number ),
            services ( service_name, price, estimated_duration_minutes )
          ),
          walk_ins (
            walkin_id,
            customer_name,
            customer_contact,
            plate_number,
            vehicle_type,
            vehicle_model,
            vehicle_color,
            notes,
            service_id,
            services ( service_name, price, estimated_duration_minutes )
          )
        `)
        .eq('queue_id', queue_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!entry) return res.status(404).json({ error: 'Queue entry not found' });
      if (!['waiting', 'called', 'in_service', 'drying'].includes(entry.queue_status)) {
        return res.status(400).json({
          error: 'Staff can only be assigned while the customer is in Queue, On Site, In Service, or Drying',
        });
      }

      const v = await validateAssignedStaffIds(shop_id, assigned_staff_ids);
      if (!v.ok) return res.status(400).json({ error: v.error });

      const conflict = await checkStaffConflicts(shop_id, v.ids, queue_id);
      if (!conflict.ok) {
        return res.status(409).json({
          error: conflict.message,
          conflict: true,
          staff_id: conflict.conflict_staff_id,
          staff_name: conflict.conflict_staff_name,
          conflicting_vehicle: conflict.conflict_vehicle,
        });
      }

      const { data: updated, error: updateErr } = await supabase
        .from('queue')
        .update({ assigned_staff_ids: v.ids })
        .eq('queue_id', queue_id)
        .select(`
          *,
          appointments (
            appointment_id,
            scheduled_datetime,
            status,
            customer_id,
            service_id,
            bay_id,
            vehicle_type,
            plate_number,
            vehicle_model,
            vehicle_color,
            notes,
            customer_profile ( full_name, contact_number ),
            services ( service_name, price, estimated_duration_minutes )
          ),
          walk_ins (
            walkin_id,
            customer_name,
            customer_contact,
            plate_number,
            vehicle_type,
            vehicle_model,
            vehicle_color,
            notes,
            service_id,
            services ( service_name, price, estimated_duration_minutes )
          )
        `)
        .single();

      if (updateErr) throw updateErr;

      // If already in_service or drying, update assigned_task on employees
      if (['in_service', 'drying'].includes(entry.queue_status)) {
        const oldStaffIds = parseStaffIdsFromRow(entry);
        const removedStaffIds = oldStaffIds.filter((id) => !v.ids.includes(id));
        if (removedStaffIds.length > 0) {
          await supabase
            .from('employees')
            .update({ assigned_task: null })
            .in('employee_id', removedStaffIds)
            .eq('assigned_task', queue_id);
        }
        if (v.ids.length > 0) {
          await supabase
            .from('employees')
            .update({ assigned_task: queue_id })
            .in('employee_id', v.ids);
        }
      }

      resolveQueueTiming(updated);
      await enrichQueueAssignedStaff(shop_id, [updated]);

      res.json({ success: true, queue_entry: updated });
    } catch (error: any) {
      console.error('Update assigned staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to update assigned staff' });
    }
  }
);


// ═══════════════════════════════════════════════════════════════════════════
// PATCH /api/owner/queue/:queue_id/status  — update queue entry status
//
// Status vocabulary (DB column: queue.queue_status):
//   waiting     — customer is in the queue but hasn't arrived yet
//   called      — "On Site": customer has physically arrived at the shop
//   in_service  — wash has started
//   drying      — "Drying & Detailing" after wash
//   served      — "Service Complete": wash is finished
//   abandoned   — customer never showed up (set ONLY by the auto no-show
//                 worker, never via this route)
//
// Allowed manual transitions (owner-driven via the mobile / web UI):
//   waiting     → called (On Site) | in_service (skip On Site, go straight to wash)
//   called      → in_service | served | waiting (undo)
//   in_service  → drying | served | called (undo)
//   drying      → served | in_service (undo)
//
// Optional body when transitioning to `called`:
//   assigned_staff_ids: string[]  — up to 5 active employee UUIDs for this shop
//
// NOT allowed manually: 'abandoned'. No-shows are detected automatically by
// the queue-worker (5-minute grace period after the scheduled appointment
// time). See packages/backend/src/services/queue-worker.ts.
// ═══════════════════════════════════════════════════════════════════════════
router.patch(
  '/:queue_id/status',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const queue_id = req.params.queue_id as string;
      // Note: `points_to_redeem` is intentionally NOT consumed from the body.
      // The customer locks the redemption amount on the booking form, and we
      // read it from `appointments.points_to_redeem` below at the `served`
      // branch. Even if a stale client sends the field, it is ignored — the
      // owner has no influence over the redemption amount.
      const { queue_status, employee_id, assigned_staff_ids } = req.body;

      if (!queue_status) {
        return res.status(400).json({ error: 'queue_status is required' });
      }

      // Manual API contract: only "On Site" / "In Service" / "Service Complete"
      // (and the corresponding undo transitions) are allowed via this route.
      // 'abandoned' is reachable ONLY through the auto no-show worker and is
      // intentionally NOT accepted here.
      const validStatuses = ['waiting', 'called', 'in_service', 'drying', 'served'];
      if (!validStatuses.includes(queue_status)) {
        return res.status(400).json({
          error: `Invalid status. Must be one of: ${validStatuses.join(', ')}. ` +
                 `Note: 'abandoned' is set automatically by the system, not manually.`,
        });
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

      // Validate transitions for the new "On Site / In Service / Service Complete" flow.
      const allowedTransitions: Record<string, string[]> = {
        waiting:    ['called', 'in_service'],
        called:     ['in_service', 'served', 'waiting'],
        in_service: ['drying', 'served', 'called'],
        drying:     ['served', 'in_service'],
      };

      const allowed = allowedTransitions[entry.queue_status];
      if (!allowed || !allowed.includes(queue_status)) {
        return res.status(400).json({
          error: `Cannot transition from '${entry.queue_status}' to '${queue_status}'`,
        });
      }

      const onSiteStaffIds = parseStaffIdsFromRow(entry);
      const effEmployeeForInService =
        queue_status === 'in_service'
          ? (employee_id || onSiteStaffIds[0] || null)
          : null;

      // ── Conflict Check on 'called' if assigned_staff_ids provided ──
      let validatedAssignedIds: string[] | undefined;
      if (queue_status === 'called' && Object.prototype.hasOwnProperty.call(req.body, 'assigned_staff_ids')) {
        const v = await validateAssignedStaffIds(shop_id, assigned_staff_ids);
        if (!v.ok) return res.status(400).json({ error: v.error });
        const conflict = await checkStaffConflicts(shop_id, v.ids, queue_id);
        if (!conflict.ok) {
          return res.status(409).json({
            error: conflict.message,
            conflict: true,
            staff_id: conflict.conflict_staff_id,
            staff_name: conflict.conflict_staff_name,
            conflicting_vehicle: conflict.conflict_vehicle,
          });
        }
        validatedAssignedIds = v.ids;
      }

      // ── Conflict Check on 'in_service' (prevent double-booking busy staff) ──
      if (queue_status === 'in_service') {
        const targetStaff = [...new Set([
          ...onSiteStaffIds,
          ...(effEmployeeForInService ? [effEmployeeForInService] : []),
        ])].filter(Boolean);

        if (targetStaff.length > 0) {
          const conflict = await checkStaffConflicts(shop_id, targetStaff, queue_id);
          if (!conflict.ok) {
            return res.status(409).json({
              error: conflict.message,
              conflict: true,
              staff_id: conflict.conflict_staff_id,
              staff_name: conflict.conflict_staff_name,
              conflicting_vehicle: conflict.conflict_vehicle,
            });
          }
        }
      }

      const updates: any = { queue_status };

      // Stamp left_queue_at only on terminal "Service Complete" transitions.
      if (queue_status === 'served') {
        updates.left_queue_at = new Date().toISOString();
      }

      // Persist primary washer on the same queue row update
      if (queue_status === 'in_service' && effEmployeeForInService) {
        updates.employee_id = effEmployeeForInService;
      }

      // Persist on-site team when marking On Site, or clear when undoing to waiting.
      if (validatedAssignedIds !== undefined) {
        updates.assigned_staff_ids = validatedAssignedIds;
      }
      if (queue_status === 'waiting' && entry.queue_status === 'called') {
        updates.assigned_staff_ids = [];
      }

      // On Site clears the 5-minute grace countdown (customer is present).
      if (queue_status === 'called') {
        updates.grace_period_ends_at = null;
      }

      const { data: updated, error: updateErr } = await supabase
        .from('queue')
        .update(updates)
        .eq('queue_id', queue_id)
        .select(`
          *,
          appointments (
            appointment_id,
            scheduled_datetime,
            status,
            customer_id,
            service_id,
            bay_id,
            vehicle_type,
            plate_number,
            vehicle_model,
            vehicle_color,
            notes,
            customer_profile ( full_name, contact_number ),
            services ( service_name, price, estimated_duration_minutes )
          ),
          walk_ins (
            walkin_id,
            customer_name,
            customer_contact,
            plate_number,
            vehicle_type,
            vehicle_model,
            vehicle_color,
            notes,
            service_id,
            services ( service_name, price, estimated_duration_minutes )
          )
        `)
        .single();

      if (updateErr) throw updateErr;

      // Also update the underlying walk-in / appointment status
      if (entry.walkin_id) {
        const walkinStatusMap: Record<string, string> = {
          called: 'waiting',
          in_service: 'in_progress',
          drying: 'in_progress',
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
          drying: 'in_progress',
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
            const shopName = (appt?.shop_profiles as any)?.shop_name || 'the shop';
            await createNotification(
              userId,
              'Checked in',
              `You've been marked as on-site at ${shopName}. Your service will begin shortly.`,
              'queue',
              'customer'
            );
          }

          // ── Notify the NEXT person in line (Almost Next) ──
          const { data: nextEntry } = await supabase
            .from('queue')
            .select('customer_id, appointment_id, queue_position, customer_profile(user_id)')
            .eq('shop_id', shop_id)
            .eq('queue_status', 'waiting')
            .order('queue_position', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (nextEntry) {
            let nextUserId = (nextEntry as any).customer_profile?.user_id;
            if (!nextUserId && nextEntry.appointment_id) {
               // Try to get from appointment if not joined
               const { data: appt } = await supabase.from('appointments').select('customer_profile(user_id)').eq('appointment_id', nextEntry.appointment_id).single();
               nextUserId = (appt?.customer_profile as any)?.user_id;
            }

            if (nextUserId) {
              await createNotification(
                nextUserId,
                'Almost up next',
                "You're next in line. Please stay close to the shop.",
                'queue',
                'customer'
              );
            }
          }
        }

        // ── Notify for Service Start ──
        if (queue_status === 'in_service') {
          const { data: appt } = await supabase
            .from('appointments')
            .select('customer_id, shop_profiles(shop_name), customer_profile(user_id)')
            .eq('appointment_id', entry.appointment_id)
            .single();
          
          const userId = (appt?.customer_profile as any)?.user_id;
          if (userId) {
            const shopName = (appt?.shop_profiles as any)?.shop_name || 'the shop';
            await createNotification(
              userId,
              'Service started',
              `Your vehicle is now being serviced at ${shopName}. We'll notify you when it's complete.`,
              'queue',
              'customer'
            );
          }
        }
      }


      if (queue_status === 'in_service') {
        const nowIso = new Date().toISOString();
        serviceStartTimes.set(queue_id, nowIso);
        const tag = `[service_started_at:${nowIso}]`;

        if (entry.walkin_id) {
          const currNotes = (entry as any).walkin?.notes || '';
          const newNotes = currNotes.includes('[service_started_at:')
            ? currNotes.replace(/\[service_started_at:[^\]]+\]/, tag)
            : (currNotes ? `${currNotes} ${tag}` : tag);
          await supabase.from('walk_ins').update({ notes: newNotes }).eq('walkin_id', entry.walkin_id);
        } else if (entry.appointment_id) {
          const currNotes = (entry as any).appointment?.notes || '';
          const newNotes = currNotes.includes('[service_started_at:')
            ? currNotes.replace(/\[service_started_at:[^\]]+\]/, tag)
            : (currNotes ? `${currNotes} ${tag}` : tag);
          await supabase.from('appointments').update({ notes: newNotes }).eq('appointment_id', entry.appointment_id);
        }

        const allServiceStaff = [...new Set([
          ...onSiteStaffIds,
          ...(effEmployeeForInService ? [effEmployeeForInService] : []),
        ])].filter(Boolean);

        if (allServiceStaff.length > 0) {
          await supabase
            .from('employees')
            .update({ assigned_task: queue_id })
            .in('employee_id', allServiceStaff);
        }
      }

      // If served, create a service record and grant reward points
      if (queue_status === 'served') {
        // Re-read queue row so employee_id / assigned_staff_ids reflect this request.
        const { data: freshEntry } = await supabase
          .from('queue')
          .select('employee_id, assigned_staff_ids')
          .eq('queue_id', queue_id)
          .maybeSingle();
        if (freshEntry) {
          (entry as any).employee_id = freshEntry.employee_id ?? (entry as any).employee_id;
          (entry as any).assigned_staff_ids =
            freshEntry.assigned_staff_ids ?? (entry as any).assigned_staff_ids;
        }
        // ── Resolve service_id, customer_id, and customer-locked redemption ──
        let resolvedServiceId: string | null = null;
        let resolvedCustomerId: string | null = null;
        // Customer-driven redemption: the only source of truth is the
        // appointment row, which the customer set on the booking form.
        // Walk-ins (no appointment) cannot redeem.
        let pointsRedeemed = 0;

        let appt: any = null;
        let walkin: any = null;

        if (entry.appointment_id) {
          const { data: apptData } = await supabase
            .from('appointments')
            .select('service_id, customer_id, points_to_redeem, notes')
            .eq('appointment_id', entry.appointment_id)
            .single();
          appt = apptData;
          if (appt) {
            enrichAppointmentWithMultiServices(appt);
          }
          resolvedServiceId = appt?.service_id ?? null;
          resolvedCustomerId = appt?.customer_id ?? null;
          pointsRedeemed = Number(appt?.points_to_redeem) || 0;
        } else if (entry.walkin_id) {
          const { data: walkinData } = await supabase
            .from('walk_ins')
            .select('service_id, notes')
            .eq('walkin_id', entry.walkin_id)
            .single();
          walkin = walkinData;
          if (walkin) {
            enrichAppointmentWithMultiServices(walkin);
          }
          resolvedServiceId = walkin?.service_id ?? null;
          // Walk-ins have no customer_id — no points
        }

        // ── Resolve Pricing and Rewards ─────────────────────────────────
        let pointsAmount = 0;
        let originalPrice = 0;
        let discountAmount = 0;

        if (resolvedServiceId) {
          const { data: serviceData } = await supabase
            .from('services')
            .select('price, reward_points')
            .eq('service_id', resolvedServiceId)
            .single();
          const basePrice = Number(serviceData?.price) || 0;
          const multiPrice = Number(appt?.multi_service_total_price || walkin?.multi_service_total_price);
          originalPrice = multiPrice > 0 ? multiPrice : basePrice;

          const activeServicesList = appt?.services_list || walkin?.services_list;
          let servicePoints = 0;
          if (Array.isArray(activeServicesList) && activeServicesList.length > 0) {
            servicePoints = activeServicesList.reduce(
              (sum: number, s: any) => sum + (Number(s.reward_points) || 1),
              0
            );
          } else {
            servicePoints = Number(serviceData?.reward_points) || 1;
          }

          const { data: shopSettings } = await supabase
            .from('shop_profiles')
            .select('grants_reward_points, reward_type, reward_value, accepts_point_redemption')
            .eq('shop_id', shop_id)
            .maybeSingle();

          // Grant points based on the service's reward_points value (set by owner per service)
          // Only skip if the shop explicitly disabled the loyalty program
          if (shopSettings?.grants_reward_points === false) {
            pointsAmount = 0;
          } else {
            pointsAmount = servicePoints;
          }

          // ── Percentage Redemption (shop-configured pts per 1%) ──
          if (shopSettings?.accepts_point_redemption !== false && resolvedCustomerId && pointsRedeemed > 0) {
            const rules = await getShopLoyaltyRules(shop_id);
            const balance = await getShopWalletBalance(resolvedCustomerId, shop_id);
            const maxRedeem = rules?.max_redeem_points ?? 100;
            const finalPointsToRedeem = capRedeemAmount(pointsRedeemed, balance, maxRedeem);
            discountAmount = rules
              ? computeRedeemDiscount(originalPrice, finalPointsToRedeem, rules)
              : originalPrice * (finalPointsToRedeem / 1000);
            pointsRedeemed = finalPointsToRedeem;
          } else {
            pointsRedeemed = 0;
            discountAmount = 0;
          }
        }

        // Final price after milestone discount
        const finalPricePaid = Math.max(0, originalPrice - discountAmount);

        // ── Create service record ─────────────────────────────────────────
        let serviceRecordId: string | null = null;
        // employee_id is stored on the queue entry when marking 'in_service'
        // (primary = explicit body, else first on-site assignee from assigned_staff_ids)
        let actualEmployeeId =
          employee_id || (entry as any).employee_id || onSiteStaffIds[0] || null;

        // Fallback: use first active employee of shop if none tracked
        if (!actualEmployeeId) {
          const { data: anyEmp } = await supabase
            .from('employees')
            .select('employee_id')
            .eq('shop_id', shop_id)
            .eq('is_active', true)
            .limit(1)
            .maybeSingle();
          actualEmployeeId = anyEmp?.employee_id ?? null;
        }

        if (resolvedServiceId && actualEmployeeId) {
          const { data: svcRecord } = await supabase
            .from('service_records')
            .insert({
              queue_id: entry.queue_id,
              shop_id,
              customer_id: resolvedCustomerId,
              walkin_id: entry.walkin_id || null,
              service_id: resolvedServiceId,
              employee_id: actualEmployeeId,
              service_start_time: serviceStartTimes.get(queue_id) || entry.joined_at,
              service_end_time: new Date().toISOString(),
              final_status: 'completed',
              points_granted: pointsAmount,
              original_price: originalPrice,
              points_redeemed: pointsRedeemed,
              discount_amount: discountAmount,
              final_amount_paid: finalPricePaid,
            })
            .select('service_record_id')
            .single();
          serviceRecordId = svcRecord?.service_record_id ?? null;
        }

        // ── Manage Reward Points Balance (per-shop wallet) ──────────────────
        if (resolvedCustomerId && (pointsAmount > 0 || pointsRedeemed > 0)) {
          await applyGlobalServiceRewards({
            customer_id: resolvedCustomerId,
            shop_id,
            pointsToGrant: pointsAmount,
            pointsRedeemed,
            service_record_id: serviceRecordId,
          });
          console.log(`✅ Processed shop rewards for customer ${resolvedCustomerId}: +${pointsAmount}, -${pointsRedeemed}`);
        }

        // ── Update Employee Productivity ──────────────────────────────────
        const productivityIds = [...new Set([
          ...((entry as any).employee_id ? [(entry as any).employee_id as string] : []),
          ...onSiteStaffIds,
        ])].filter(Boolean);
        if (productivityIds.length) {
          for (const eid of productivityIds) {
            await updateEmployeeProductivity(eid);
          }
        }

        // ── Customer Notifications ────────────────────────────────────────
        if (queue_status === 'served' && resolvedCustomerId) {
          const { data: profile } = await supabase
            .from('customer_profile')
            .select('user_id')
            .eq('customer_id', resolvedCustomerId)
            .maybeSingle();

          if (profile?.user_id) {
            const { data: shopRow } = await supabase
              .from('shop_profiles')
              .select('shop_name')
              .eq('shop_id', shop_id)
              .maybeSingle();
            const shopNameL = shopRow?.shop_name || 'the shop';

            const balance = await getShopWalletBalance(resolvedCustomerId, shop_id);
            let completeBody = `Your vehicle is ready for pickup at ${shopNameL}.`;
            if (pointsAmount > 0) {
              completeBody += ` You earned ${pointsAmount} point${pointsAmount === 1 ? '' : 's'} at this shop.`;
            }
            if (balance > 0) {
              completeBody += ` Your ${shopNameL} points balance is now ${balance} pts.`;
            }

            await createNotification(
              profile.user_id,
              'Service complete',
              completeBody,
              'queue',
              'customer'
            );
          }
        } else if (queue_status === 'abandoned') {
           // Notify if it was an appointment
           const customerUserId = (entry as any).appointment?.customer_profile?.user_id;
           if (customerUserId) {
             await createNotification(
               customerUserId,
               'Queue entry closed',
               'Your queue entry was marked as closed. Contact the shop if this was unintended.',
               'queue',
               'customer'
             );
           }
        }
      }

      if (['served', 'abandoned', 'waiting'].includes(queue_status) || (queue_status === 'called' && ['in_service', 'drying'].includes(entry.queue_status))) {
        // Free up all employees who were working on this task
        await supabase
          .from('employees')
          .update({ assigned_task: null })
          .eq('assigned_task', queue_id);
        serviceStartTimes.delete(queue_id);
      }

      resolveQueueTiming(updated);
      await enrichQueueAssignedStaff(shop_id, [updated]);

      void AuditService.logActivity(req.user!.user_id, 'owner', 'QUEUE_STATUS_CHANGED', {
        targetId: queue_id as string,
        targetType: 'queue',
        details: {
          shop_id,
          from: entry.queue_status,
          to: queue_status,
          walkin_id: entry.walkin_id ?? null,
          appointment_id: entry.appointment_id ?? null,
        },
      });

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
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!entry) return res.status(404).json({ error: 'Queue entry not found or already completed' });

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

      // If customer paid with points, refund their points upon manual removal
      if (entry.appointment_id) {
        const { data: appt } = await supabase
          .from('appointments')
          .select('customer_id, payment_method, points_spent')
          .eq('appointment_id', entry.appointment_id)
          .maybeSingle();
        if (appt && appt.payment_method === 'points' && (appt.points_spent ?? 0) > 0) {
          try {
            await refundGlobalPoints({
              customer_id: appt.customer_id,
              shop_id,
              amount: appt.points_spent,
              notes: `Refund for manually removed appointment ${entry.appointment_id}`,
            });
          } catch (refundErr) {
            console.error('Failed to refund points on queue removal:', refundErr);
          }
        }

        // Notify customer that booking was removed by shop
        const { data: userLink } = await supabase
          .from('appointments')
          .select('customer_profile(user_id)')
          .eq('appointment_id', entry.appointment_id)
          .maybeSingle();
        const targetUserId = (userLink?.customer_profile as any)?.user_id;
        if (targetUserId) {
          await createNotification(
            targetUserId,
            'Queue entry removed',
            'Your booking was removed from the live queue by the shop owner.',
            'appointment',
            'customer'
          );
        }
      }

      // 1. Delete from queue
      const { error: delQueueErr } = await supabase
        .from('queue')
        .delete()
        .eq('queue_id', queue_id);

      if (delQueueErr) throw delQueueErr;

      // 2. Delete underlying record (walk-in or appointment)
      if (entry.walkin_id) {
        await supabase.from('walk_ins').delete().eq('walkin_id', entry.walkin_id);
      }
      if (entry.appointment_id) {
        await supabase.from('appointments').delete().eq('appointment_id', entry.appointment_id);
      }

      // 3. Compact remaining queue positions for this shop
      const { data: remaining } = await supabase
        .from('queue')
        .select('queue_id, queue_position')
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
        .order('queue_position', { ascending: true });

      if (remaining && remaining.length > 0) {
        for (let idx = 0; idx < remaining.length; idx++) {
          const expectedPos = idx + 1;
          if (remaining[idx].queue_position !== expectedPos) {
            await supabase
              .from('queue')
              .update({ queue_position: expectedPos })
              .eq('queue_id', remaining[idx].queue_id);
          }
        }
      }

      void AuditService.logActivity(req.user!.user_id, 'owner', 'QUEUE_ENTRY_REMOVED', {
        targetId: queue_id as string,
        targetType: 'queue',
        details: {
          shop_id,
          previous_status: entry.queue_status,
          walkin_id: entry.walkin_id ?? null,
          appointment_id: entry.appointment_id ?? null,
          action: 'deleted',
        },
        severity: 'info',
      });

      res.json({ success: true, message: 'Queue entry deleted' });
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

      // Active queue count (waiting + called + in_service + drying)
      const { data: activeQueue, error: activeErr } = await supabase
        .from('queue')
        .select('queue_id, queue_status')
        .eq('shop_id', shop_id)
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying']);

      if (activeErr) throw activeErr;

      const waiting = activeQueue?.filter((q) => q.queue_status === 'waiting').length ?? 0;
      const called = activeQueue?.filter((q) => q.queue_status === 'called').length ?? 0;
      const in_service = activeQueue?.filter((q) => q.queue_status === 'in_service').length ?? 0;
      const drying = activeQueue?.filter((q) => q.queue_status === 'drying').length ?? 0;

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
        active: {
          waiting,
          called,
          in_service,
          drying,
          total: waiting + called + in_service + drying,
        },
        served_today: servedToday ?? 0,
      });
    } catch (error: any) {
      console.error('Queue stats error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch queue stats' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/owner/queue/:queue_id/location-data
// Returns the shop lat/lng + customer_id so the owner web can open a
// live-location map modal for any queue entry.
// ═══════════════════════════════════════════════════════════════════════════
router.get(
  '/:queue_id/location-data',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { queue_id } = req.params;

      // Get the queue entry
      const { data: entry, error: entryErr } = await supabase
        .from('queue')
        .select(`
          queue_id, appointment_id, walkin_id, entry_type,
          appointments ( customer_id, customer_profile ( full_name ) ),
          walk_ins ( customer_name )
        `)
        .eq('queue_id', queue_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (entryErr) throw entryErr;
      if (!entry) return res.status(404).json({ error: 'Queue entry not found' });

      // Get shop lat/lng
      const { data: shop, error: shopErr } = await supabase
        .from('shop_profiles')
        .select('shop_name, shop_address, latitude, longitude')
        .eq('shop_id', shop_id)
        .single();

      if (shopErr) throw shopErr;

      const appt = (entry as any).appointments;
      const walkin = (entry as any).walk_ins;

      const customer_id = appt?.customer_id ?? null;
      const customer_name = appt?.customer_profile?.full_name ?? walkin?.customer_name ?? 'Unknown';

      /** Match mobile LiveLocationConfig.liveMaxAge (60s). */
      const LIVE_LOCATION_MS = 60 * 1000;

      let customer_location: {
        latitude: number;
        longitude: number;
        location_updated_at: string | null;
        is_live: boolean;
      } | null = null;

      let selected_route: {
        shop_id: string;
        route_index: number;
        coordinates: Array<[number, number]>;
        distance_m: number;
        duration_s: number;
        selected_at: string | null;
      } | null = null;

      let route_alternatives: Array<{
        index: number;
        coordinates: Array<[number, number]>;
        distance_m: number;
        duration_s: number;
      }> | null = null;

      let recommended_index: number | null = null;
      let is_navigating = false;

      if (customer_id) {
        let profile: {
          current_latitude: unknown;
          current_longitude: unknown;
          location_updated_at?: string | null;
          nav_shop_id?: string | null;
          nav_route_polyline?: Array<[number, number]> | null;
          nav_route_distance_m?: number | null;
          nav_route_duration_s?: number | null;
          nav_route_index?: number | null;
          nav_route_selected_at?: string | null;
          nav_route_alternatives?: Array<{
            index?: number;
            coordinates?: Array<[number, number]>;
            distance_m?: number;
            duration_s?: number;
          }> | null;
          nav_recommended_index?: number | null;
          nav_is_navigating?: boolean | null;
        } | null = null;

        const full = await supabase
          .from('customer_profile')
          .select(
            'current_latitude, current_longitude, location_updated_at, nav_shop_id, nav_route_polyline, nav_route_distance_m, nav_route_duration_s, nav_route_index, nav_route_selected_at, nav_route_alternatives, nav_recommended_index, nav_is_navigating'
          )
          .eq('customer_id', customer_id)
          .maybeSingle();

        if (full.error?.code === 'PGRST204') {
          const lite = await supabase
            .from('customer_profile')
            .select('current_latitude, current_longitude')
            .eq('customer_id', customer_id)
            .maybeSingle();
          if (!lite.error) profile = lite.data;
        } else if (!full.error) {
          profile = full.data;
        }

        if (
          profile?.current_latitude != null &&
          profile?.current_longitude != null
        ) {
          const updatedAt = profile.location_updated_at ?? null;
          const isLive = updatedAt
            ? Date.now() - new Date(updatedAt).getTime() <= LIVE_LOCATION_MS
            : true; // legacy DB without location_updated_at — cannot detect staleness
          customer_location = {
            latitude: Number(profile.current_latitude),
            longitude: Number(profile.current_longitude),
            location_updated_at: updatedAt,
            is_live: isLive,
          };
        }

        if (
          profile?.nav_shop_id === shop_id &&
          profile.nav_is_navigating === true &&
          Array.isArray(profile.nav_route_polyline) &&
          profile.nav_route_polyline.length >= 2
        ) {
          selected_route = {
            shop_id: profile.nav_shop_id,
            route_index: Number(profile.nav_route_index ?? 0),
            coordinates: profile.nav_route_polyline,
            distance_m: Number(profile.nav_route_distance_m ?? 0),
            duration_s: Number(profile.nav_route_duration_s ?? 0),
            selected_at: profile.nav_route_selected_at ?? null,
          };
          is_navigating = true;
        } else if (
          profile?.nav_shop_id === shop_id &&
          profile.nav_is_navigating !== true &&
          Array.isArray(profile.nav_route_alternatives) &&
          profile.nav_route_alternatives.length > 0
        ) {
          route_alternatives = profile.nav_route_alternatives
            .map((row, i) => ({
              index: Number(row.index ?? i),
              coordinates: Array.isArray(row.coordinates) ? row.coordinates : [],
              distance_m: Number(row.distance_m ?? 0),
              duration_s: Number(row.duration_s ?? 0),
            }))
            .filter((row) => row.coordinates.length >= 2);
          recommended_index = Number(profile.nav_recommended_index ?? 0);
          if (route_alternatives.length === 0) route_alternatives = null;
        }
      }

      res.json({
        queue_id,
        shop_id,
        customer_id,
        customer_name,
        is_walkin: !!entry.walkin_id,
        customer_location,
        selected_route,
        route_alternatives,
        recommended_index,
        is_navigating,
        shop: {
          name: shop.shop_name,
          address: shop.shop_address,
          latitude: shop.latitude,
          longitude: shop.longitude,
        },
      });
    } catch (error: any) {
      console.error('Location data error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch location data' });
    }
  }
);

export default router;
