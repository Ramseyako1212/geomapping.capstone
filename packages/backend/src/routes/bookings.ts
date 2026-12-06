import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { BookingSchema, RescheduleBookingSchema, UpdateArrivalStatusSchema, ApproveLatenessExceptionSchema } from '../validators/schemas';
import { createNotification } from './notifications';
import { getAvailableSlots } from '../utils/booking-discovery';
import { AuditService } from '../services/audit';
import { appointmentHasFeedback, buildLegacyFeedbackClaims } from '../utils/feedback-linkage';
import { enrichAppointmentWithLatenessPolicy, setNoteTag } from '../utils/lateness-policy';
import {
  applyGlobalServiceRewards,
  capRedeemAmount,
  debitGlobalPoints,
  refundGlobalPoints,
  getShopWalletBalance,
  getShopLoyaltyRules,
  computeRedeemDiscount,
} from '../utils/global-rewards';
import {
  getShopLocalDayAndTime,
  getShopWashingCapacity,
  parseShopLocalDateTime,
  shopAcceptsBookings,
  normalizeManualStatus,
} from '../utils/shop-hours';
import {
  applySchedulingBuffer,
  assignBayForInterval,
  collectBayOccupancy,
  countOverlappingBlocks,
  ensureShopBaysSynced,
  getShopBaySettings,
  holdEndForJob,
  isExclusionViolation,
  withShopBayLock,
} from '../utils/bay-scheduling';
import {
  resolveServicePricingAndDuration,
  parseServiceCatalog,
  isCompatibleAddon,
  readBookedServices,
  getBookedServiceDuration,
  inferVehicleSize,
} from '../utils/service-catalog';
import {
  getRecommendedShops,
  getGlobalServiceCatalog,
} from '../utils/shop-recommendations';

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

  const byId = new Map(
    (employees ?? []).map((e: any) => [e.employee_id as string, e]),
  );

  // Preserve assignment order (primary first, then on-site team).
  return Array.from(ids)
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((e: any) => ({
      employee_id: e.employee_id,
      full_name: e.full_name,
      position: e.position ?? null,
    }));
}

/** Attach service_records receipt fields to a history row (appointment or walk-in). */
async function enrichHistoryWithServiceSummary(appt: any): Promise<void> {
  const isWalkin = appt.is_walkin === true;
  const rowId = appt.appointment_id as string;

  let queueEntry: { queue_id: string } | null = null;
  if (isWalkin) {
    const { data } = await supabase
      .from('queue')
      .select('queue_id')
      .eq('walkin_id', rowId)
      .order('joined_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    queueEntry = data;
  } else {
    const { data } = await supabase
      .from('queue')
      .select('queue_id')
      .eq('appointment_id', rowId)
      .order('joined_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    queueEntry = data;
  }

  let svcRec: any = null;
  if (queueEntry?.queue_id) {
    const { data } = await supabase
      .from('service_records')
      .select(
        'service_record_id, final_amount_paid, discount_amount, points_redeemed, original_price, points_granted, service_start_time, service_end_time, employee_id'
      )
      .eq('queue_id', queueEntry.queue_id)
      .maybeSingle();
    svcRec = data;
  }
  if (!svcRec && isWalkin) {
    const { data } = await supabase
      .from('service_records')
      .select(
        'service_record_id, final_amount_paid, discount_amount, points_redeemed, original_price, points_granted, service_start_time, service_end_time, employee_id'
      )
      .eq('walkin_id', rowId)
      .order('service_end_time', { ascending: false })
      .limit(1)
      .maybeSingle();
    svcRec = data;
  }

  if (svcRec) {
    appt.service_record_id = svcRec.service_record_id;
    appt.final_amount_paid = svcRec.final_amount_paid;
    appt.discount_amount = svcRec.discount_amount ?? 0;
    appt.points_redeemed = svcRec.points_redeemed ?? 0;
    appt.original_price = svcRec.original_price ?? appt.services?.price ?? null;
    appt.points_granted = svcRec.points_granted ?? 0;
    appt.service_start_time = svcRec.service_start_time ?? null;
    appt.service_end_time = svcRec.service_end_time ?? null;
    appt.assigned_staff = await resolveStaffForBooking(
      queueEntry?.queue_id ?? null,
      svcRec.employee_id ?? null
    );
    return;
  }

  if (appt.status === 'completed') {
    const basePrice = Number(appt.services?.price) || 0;
    const lockedRedeem = isWalkin
      ? 0
      : Math.min(Number(appt.points_to_redeem) || 0, 100);
    const fallbackDiscount = basePrice * (lockedRedeem / 1000);
    const grantedPoints = Number(appt.services?.reward_points) || 1;

    appt.service_record_id = `pending_${rowId}`;
    appt.original_price = basePrice;
    appt.discount_amount = fallbackDiscount;
    appt.points_redeemed = lockedRedeem;
    appt.points_granted = isWalkin ? 0 : grantedPoints;
    appt.final_amount_paid = Math.max(0, basePrice - fallbackDiscount);
    appt.assigned_staff = await resolveStaffForBooking(queueEntry?.queue_id ?? null, null);
  }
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

    // 2. Only refund if points were spent (pay-with-points path)
    if (appt.payment_method === 'points' && (appt.points_spent ?? 0) > 0 && appt.shop_id) {
      console.log(`[Refund] Processing ${appt.points_spent} points refund for appt ${appointment_id}`);
      await refundGlobalPoints({
        customer_id: appt.customer_id,
        shop_id: appt.shop_id,
        amount: appt.points_spent!,
        notes: `Refund for cancelled appointment ${appointment_id}`,
      });
      console.log(`[Refund] Successfully refunded ${appt.points_spent} points to customer ${appt.customer_id}`);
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
export function enrichAppointmentWithMultiServices(appt: any) {
  if (!appt) return appt;
  const notesStr = String(appt.notes || '');

  const groupMatch = notesStr.match(/\[Group:\s*([a-f0-9\-]+)\]/i);
  if (groupMatch) {
    appt.group_booking_id = groupMatch[1];
  }

  const sizeMatch = notesStr.match(/\[Size:\s*([A-Za-z]+)\]/i);
  if (sizeMatch) {
    appt.vehicle_size = sizeMatch[1];
  }

  const indexMatch = notesStr.match(/\[Vehicle:\s*(\d+)\/(\d+)\]/i);
  if (indexMatch) {
    appt.vehicle_index = parseInt(indexMatch[1], 10);
    appt.total_vehicles = parseInt(indexMatch[2], 10);
  }

  const totalMatch = notesStr.match(/\[VehicleTotal:\s*([\d\.]+)\]/i);
  if (totalMatch) {
    const parsedTotal = parseFloat(totalMatch[1]);
    if (!isNaN(parsedTotal) && parsedTotal > 0) {
      appt.multi_service_total_price = parsedTotal;
    }
  }

  const bookedServices = readBookedServices(notesStr);
  if (bookedServices.length) {
    appt.services_list = bookedServices;
    const calcPrice = bookedServices.reduce((sum, service) => sum + (Number(service.price) || 0), 0);
    if (calcPrice > 0 && !appt.multi_service_total_price) {
      appt.multi_service_total_price = calcPrice;
    }
  }
  enrichAppointmentWithLatenessPolicy(appt);
  return appt;
}

// ───────────────────────────────────────────────────────────────────────────
// POST /api/bookings
// Customer creates a new appointment (supports multiple vehicles & services).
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
        service_ids: reqServiceIds,
        vehicles: reqVehicles,
        scheduled_datetime,
        vehicle_type,
        plate_number,
        vehicle_model,
        vehicle_color,
        notes,
        payment_method,
        points_to_redeem: rawPointsToRedeem,
        bay_id: requestedBayIdRaw,
        vehicle_size: requestedVehicleSizeRaw,
        policy_accepted,
        policy_version,
      } = req.body;

      const requestedVehicleSize = typeof requestedVehicleSizeRaw === 'string' ? requestedVehicleSizeRaw.trim() : null;
      const requestedBayId =
        typeof requestedBayIdRaw === 'string' && requestedBayIdRaw.trim()
          ? requestedBayIdRaw.trim()
          : null;

      if (!shop_id || !scheduled_datetime) {
        return res.status(400).json({ error: 'shop_id and scheduled_datetime are required' });
      }

      // Normalize vehicles list
      let vehiclesList: Array<{
        id?: string;
        nickname?: string;
        plate_number: string;
        vehicle_type: string;
        vehicle_size: string;
        vehicle_model: string;
        vehicle_color: string;
        service_ids: string[];
        main_service_id?: string;
        bay_id?: string | null;
      }> = [];

      if (Array.isArray(reqVehicles) && reqVehicles.length > 0) {
        vehiclesList = reqVehicles.map((v: any) => ({
          id: v.id,
          nickname: v.nickname || v.vehicle_name,
          plate_number: String(v.plate_number || '').trim().toUpperCase(),
          vehicle_type: String(v.vehicle_type || '').trim(),
          vehicle_size: String(v.vehicle_size || requestedVehicleSize || 'Medium').trim(),
          vehicle_model: String(v.vehicle_model || '').trim(),
          vehicle_color: String(v.vehicle_color || '').trim(),
          main_service_id: typeof v.main_service_id === 'string' ? v.main_service_id : undefined,
          service_ids: Array.from(new Set((Array.isArray(v.service_ids) ? v.service_ids : []).map(String).filter(Boolean))),
          bay_id: v.bay_id || null,
        }));
      } else {
        const fallbackServiceIds = Array.isArray(reqServiceIds) && reqServiceIds.length > 0
          ? Array.from(new Set(reqServiceIds.map(String).filter(Boolean)))
          : (service_id ? [String(service_id)] : []);

        if (fallbackServiceIds.length === 0) {
          return res.status(400).json({ error: 'At least one service is required' });
        }
        if (!plate_number || !vehicle_type || !vehicle_model || !vehicle_color) {
          return res.status(400).json({ error: 'Vehicle details (plate, type, model, color) are required' });
        }

        vehiclesList = [{
          plate_number: String(plate_number).trim().toUpperCase(),
          vehicle_type: String(vehicle_type).trim(),
          vehicle_size: String(requestedVehicleSize || 'Medium').trim(),
          vehicle_model: String(vehicle_model).trim(),
          vehicle_color: String(vehicle_color).trim(),
          service_ids: fallbackServiceIds,
          bay_id: requestedBayId,
        }];
      }

      // Ensure every vehicle has at least one service and no duplicate vehicles exist in the same booking
      const seenVehicleIds = new Set<string>();
      const seenNormalizedPlates = new Set<string>();
      for (const v of vehiclesList) {
        if (!v.service_ids || v.service_ids.length === 0) {
          return res.status(400).json({ error: `Vehicle ${v.plate_number || 'selected'} must have at least one service` });
        }
        const vehicleId = typeof v.id === 'string' ? v.id.trim() : '';
        if (vehicleId) {
          if (seenVehicleIds.has(vehicleId)) {
            return res.status(400).json({
              error: 'Each registered vehicle can only be selected once per booking.',
            });
          }
          seenVehicleIds.add(vehicleId);
        }
        const normalizedPlate = String(v.plate_number || '').trim().toUpperCase().replace(/\s+/g, '');
        if (normalizedPlate) {
          if (seenNormalizedPlates.has(normalizedPlate)) {
            return res.status(400).json({
              error: `Vehicle ${v.plate_number} is already selected in this booking. Each vehicle can only be selected once per booking.`,
            });
          }
          seenNormalizedPlates.add(normalizedPlate);
        }
      }

      // ── Customer-locked partial-discount redemption ─────────────────────
      let pointsToRedeemPartial = Number(rawPointsToRedeem ?? 0);
      if (!Number.isFinite(pointsToRedeemPartial)) pointsToRedeemPartial = 0;
      if (payment_method === 'points') {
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
      }

      // Validate the shop exists and is active
      const { data: shop } = await supabase
        .from('shop_profiles')
        .select('shop_id, shop_name, queue_capacity, accepts_point_redemption, min_points_for_redemption, reward_type, reward_value, manual_status')
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (!shop) {
        return res.status(404).json({ error: 'Shop not found' });
      }

      const manualStatus = normalizeManualStatus((shop as any).manual_status);
      if (!shopAcceptsBookings(manualStatus)) {
        return res.status(403).json({
          error: 'This shop is currently Busy and is not accepting new bookings. Please try again later.',
          accepting_bookings: false,
        });
      }

      if (pointsToRedeemPartial > 0) {
        if (shop.accepts_point_redemption === false) {
          return res.status(400).json({ error: 'This shop does not accept point redemptions' });
        }
        const rules = await getShopLoyaltyRules(shop_id);
        const minPts = rules?.min_points_for_redemption ?? Number(shop.min_points_for_redemption ?? 0);
        if (minPts > 0 && pointsToRedeemPartial < minPts) {
          return res.status(400).json({
            error: `Minimum redemption at this shop is ${minPts} points`,
          });
        }
        const maxRedeem = rules?.max_redeem_points ?? 100;
        if (pointsToRedeemPartial > maxRedeem) {
          return res.status(400).json({
            error: `Maximum redemption at this shop is ${maxRedeem} points`,
          });
        }
        const currentBalance = await getShopWalletBalance(customer_id, shop_id);
        if (pointsToRedeemPartial > currentBalance) {
          return res.status(400).json({
            error: `Insufficient points at this shop. You chose ${pointsToRedeemPartial}, but only have ${currentBalance} here.`,
          });
        }
      }

      // Validate all services belong to the shop and are active
      const allServiceIds = Array.from(new Set(vehiclesList.flatMap((v) => v.service_ids)));
      const { data: servicesRows, error: servicesError } = await supabase
        .from('services')
        .select('service_id, service_name, price, estimated_duration_minutes, service_description, reward_points')
        .in('service_id', allServiceIds)
        .eq('shop_id', shop_id)
        .eq('is_active', true);

      if (servicesError) throw servicesError;
      const serviceMap = new Map<string, any>((servicesRows || []).map((s) => [s.service_id, s]));
      for (const sId of allServiceIds) {
        if (!serviceMap.has(sId)) {
          return res.status(404).json({
            code: 'BOOKING_SERVICES_UNAVAILABLE',
            error: 'A selected service is no longer available. Review your service selection.',
          });
        }
      }

      const catalogById = new Map(servicesRows?.map((row) =>
        [row.service_id, parseServiceCatalog(row)]) ?? []);
      for (const vehicle of vehiclesList) {
        const [mainId, ...extraIds] = vehicle.service_ids;
        const main = catalogById.get(mainId);
        if (main.service_kind === 'addon' ||
            (vehicle.main_service_id !== undefined && vehicle.main_service_id !== mainId)) {
          return res.status(400).json({
            code: 'BOOKING_SERVICES_UNAVAILABLE',
            error: 'Select a main service before adding optional services',
          });
        }
        for (const extraId of extraIds) {
          const extra = catalogById.get(extraId);
          // Older clients can still submit the original multi-service format.
          if (extra.service_kind === 'main' && vehicle.main_service_id === undefined) continue;
          const size = resolveServicePricingAndDuration(
            serviceMap.get(extraId), vehicle.vehicle_size, vehicle.vehicle_type, vehicle.vehicle_model
          ).vehicle_size;
          if (!isCompatibleAddon(extra, mainId, size)) {
            return res.status(400).json({
              code: 'BOOKING_SERVICES_UNAVAILABLE',
              error: 'An add-on is no longer available. Review your service selection.',
            });
          }
        }
      }

      // Compute pricing and duration for each vehicle and each selected service
      const vehiclesBreakdown = vehiclesList.map((veh, vIdx) => {
        let vehSubtotal = 0;
        let vehDuration = 0;
        const resolvedServices = veh.service_ids.map((sId) => {
          const svc = serviceMap.get(sId);
          const { price, duration_minutes, vehicle_size } = resolveServicePricingAndDuration(
            svc,
            veh.vehicle_size,
            veh.vehicle_type,
            veh.vehicle_model
          );
          vehSubtotal += Number(price);
          vehDuration += Number(duration_minutes);
          return {
            service_id: sId,
            service_name: svc.service_name,
            service_kind: catalogById.get(sId).service_kind,
            price,
            duration_minutes,
            vehicle_size,
            reward_points: Number(svc.reward_points) || 1,
          };
        });

        return {
          ...veh,
          vehicle_index: vIdx + 1,
          services: resolvedServices,
          subtotal: vehSubtotal,
          duration_minutes: vehDuration,
        };
      });

      const grandTotalPrice = vehiclesBreakdown.reduce((sum, v) => sum + v.subtotal, 0);

      // Validate scheduled time is in the future
      const scheduledDate = parseShopLocalDateTime(scheduled_datetime);
      if (Number.isNaN(scheduledDate.getTime())) {
        return res.status(400).json({ error: 'Invalid scheduled_datetime' });
      }
      if (scheduledDate <= new Date()) {
        return res.status(400).json({ error: 'Scheduled time must be in the future' });
      }

      // Validate booking is within 30 days
      const maxDate = new Date();
      maxDate.setDate(maxDate.getDate() + 30);
      if (scheduledDate > maxDate) {
        return res.status(400).json({ error: 'Booking cannot be more than 30 days in advance' });
      }

      // Operating Hours check
      const { dayOfWeek, timeVal: scheduledTimeVal } = getShopLocalDayAndTime(scheduledDate);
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
        const openRaw = hours.open_time || hours.opening_time;
        const closeRaw = hours.close_time || hours.closing_time;
        if (openRaw && closeRaw) {
          const [openH, openM] = String(openRaw).split(':').map(Number);
          const [closeH, closeM] = String(closeRaw).split(':').map(Number);
          const openVal = openH * 100 + openM;
          const closeVal = closeH * 100 + closeM;
          if (scheduledTimeVal < openVal || scheduledTimeVal > closeVal) {
            return res.status(400).json({
              error: `Shop is only open between ${openRaw} and ${closeRaw}`,
            });
          }
        }
      }

      // Capacity & composite duration calculation
      const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shop_id);
      const totalVehiclesCount = vehiclesBreakdown.length;

      let compositeDuration = 0;
      if (totalVehiclesCount <= washingBays) {
        compositeDuration = Math.max(...vehiclesBreakdown.map((v) => v.duration_minutes), 30);
      } else {
        const maxSingle = Math.max(...vehiclesBreakdown.map((v) => v.duration_minutes), 30);
        const waves = Math.ceil(totalVehiclesCount / Math.max(washingBays, 1));
        compositeDuration = maxSingle * waves;
      }

      const serviceDuration = compositeDuration;
      const newStart = scheduledDate;
      const newEnd = holdEndForJob(newStart, serviceDuration, bufferMinutes);

      const windowStart = new Date(newStart.getTime() - 24 * 3600000);
      const blocks = applySchedulingBuffer(
        await collectBayOccupancy(supabase, shop_id, windowStart, newEnd),
        bufferMinutes
      );
      const overlappingCount = countOverlappingBlocks(blocks, newStart, newEnd);

      const freeBaysCount = Math.max(0, washingBays - overlappingCount);
      if (freeBaysCount < 1 || (totalVehiclesCount <= washingBays && freeBaysCount < totalVehiclesCount)) {
        return res.status(409).json({
          error: `Not enough bays available for ${totalVehiclesCount} vehicle(s) at this time (${freeBaysCount} free of ${washingBays}). Please choose another time.`,
        });
      }

      // 3. Check for duplicate vehicle booking (prevent double-booking the SAME vehicle in overlapping time window)
      const slotStart = new Date(scheduledDate.getTime() - 30 * 60000).toISOString();
      const slotEnd = new Date(scheduledDate.getTime() + 30 * 60000).toISOString();

      const { data: existingAppts } = await supabase
        .from('appointments')
        .select('appointment_id, plate_number')
        .eq('customer_id', customer_id)
        .gte('scheduled_datetime', slotStart)
        .lte('scheduled_datetime', slotEnd)
        .in('status', ['booked', 'confirmed', 'in_progress']);

      if (existingAppts && existingAppts.length > 0) {
        const existingPlates = new Set(
          existingAppts
            .map((a: any) => (a.plate_number || '').trim().toUpperCase().replace(/\s+/g, ''))
            .filter(Boolean)
        );
        const incomingPlates = vehiclesBreakdown
          .map((v: any) => (v.plate_number || '').trim().toUpperCase().replace(/\s+/g, ''))
          .filter(Boolean);

        const duplicatePlate = incomingPlates.find((p: string) => existingPlates.has(p));
        if (duplicatePlate) {
          return res.status(409).json({
            error: `Vehicle with plate ${duplicatePlate} already has an active booking during this time slot. Please choose a different time.`,
          });
        }
        if (incomingPlates.length === 0 && existingPlates.size === 0) {
          return res.status(409).json({
            error: 'You already have an existing booking during this time slot. Please choose a different time.',
          });
        }
      }

      // 4. Handle "Pay with Points" logic
      let pointsToRedeem = 0;
      if (payment_method === 'points') {
        const conversionRate = 10; // ₱10 = 1 pt
        pointsToRedeem = Math.floor(Number(grandTotalPrice) / conversionRate);

        if (pointsToRedeem <= 0) {
          return res.status(400).json({ error: 'Total amount is too low to pay with points' });
        }

        if (shop.accepts_point_redemption === false) {
          return res.status(400).json({ error: 'This shop does not accept point redemptions' });
        }

        const shopBalance = await getShopWalletBalance(customer_id, shop_id);
        if (shopBalance < pointsToRedeem) {
          return res.status(400).json({
            error: `Insufficient points at this shop. Needed: ${pointsToRedeem}, Have: ${shopBalance}`,
          });
        }

        const ok = await debitGlobalPoints({
          customer_id,
          shop_id,
          amount: pointsToRedeem,
          notes: `Paid for ${vehiclesBreakdown.length} vehicle(s) booking with points`,
        });
        if (!ok) {
          return res.status(400).json({ error: 'Insufficient points at this shop. Please try again.' });
        }
      }

      // Create appointments atomically under withShopBayLock
      const groupBookingId = crypto.randomUUID();
      const createdAppointments: any[] = [];
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dayName = days[scheduledDate.getDay()];
      const timeStr = scheduledDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const bookingLabel = `Booked for ${dayName} at ${timeStr}`;

      let primaryAppointment: any = null;
      try {
        primaryAppointment = await withShopBayLock(shop_id, async () => {
          const bayRows = await ensureShopBaysSynced(supabase, shop_id, washingBays);
          const usedBaysInBatch = new Set<string>();

          for (const vItem of vehiclesBreakdown) {
            let assignedBayId = await assignBayForInterval(
              supabase,
              shop_id,
              scheduledDate,
              vItem.duration_minutes,
              {
                preferredBayId: vItem.bay_id || undefined,
                requirePreferred: Boolean(vItem.bay_id),
              }
            );

            // Avoid reusing the same bay for distinct parallel vehicles if multiple free bays exist
            if (assignedBayId && usedBaysInBatch.has(assignedBayId) && bayRows.length > usedBaysInBatch.size) {
              const alternativeBay = bayRows.find((b) => !usedBaysInBatch.has(b.bay_id));
              if (alternativeBay) assignedBayId = alternativeBay.bay_id;
            }
            if (assignedBayId) usedBaysInBatch.add(assignedBayId);

            const bayHoldEnd = holdEndForJob(scheduledDate, vItem.duration_minutes, bufferMinutes);
            const sizeTag = `[Size: ${vItem.vehicle_size}]`;
            const groupTag = `[Group: ${groupBookingId}]`;
            const indexTag = `[Vehicle: ${vItem.vehicle_index}/${totalVehiclesCount}]`;
            const servicesJson = JSON.stringify(vItem.services.map((s) => ({
              service_id: s.service_id,
              service_name: s.service_name,
              service_kind: s.service_kind,
              price: s.price,
              duration_minutes: s.duration_minutes,
              reward_points: s.reward_points ?? 1,
            })));
            const servicesTag = `[Services: ${servicesJson}]`;
            const subtotalTag = `[VehicleTotal: ${vItem.subtotal}]`;
            const nicknameTag = vItem.nickname ? `[Nickname: ${vItem.nickname}]` : '';
            const policyTag = policy_accepted
              ? `[PolicyAccepted: ${policy_version || 'v1.0'}, ${new Date().toISOString()}]`
              : `[PolicyAccepted: v1.0, ${new Date().toISOString()}]`;
            const arrivalTag = `[ArrivalStatus: pending]`;

            const formattedNotes = [
              notes ? notes.trim() : null,
              groupTag,
              indexTag,
              nicknameTag,
              sizeTag,
              subtotalTag,
              servicesTag,
              policyTag,
              arrivalTag,
              `(${bookingLabel})`,
            ].filter(Boolean).join(' ');

            const primaryServiceId = vItem.services[0].service_id;
            const payload: Record<string, unknown> = {
              customer_id,
              shop_id,
              service_id: primaryServiceId,
              scheduled_datetime: scheduledDate.toISOString(),
              vehicle_type: vItem.vehicle_type,
              plate_number: vItem.plate_number,
              vehicle_model: vItem.vehicle_model,
              vehicle_color: vItem.vehicle_color,
              notes: formattedNotes,
              status: 'confirmed',
              payment_method: payment_method || 'cash',
              points_spent: vItem.vehicle_index === 1 ? pointsToRedeem : 0,
              points_to_redeem: vItem.vehicle_index === 1 ? pointsToRedeemPartial : 0,
              ...(assignedBayId
                ? { bay_id: assignedBayId, bay_hold_end: bayHoldEnd.toISOString() }
                : {}),
            };

            const selectCols = `
              appointment_id,
              status,
              scheduled_datetime,
              bay_id,
              vehicle_type,
              plate_number,
              vehicle_model,
              vehicle_color,
              notes,
              created_at,
              payment_method,
              points_spent,
              points_to_redeem,
              shop_profiles ( shop_id, shop_name, shop_address, contact_number ),
              services ( service_id, service_name, price, estimated_duration_minutes, service_description ),
              shop_bays ( bay_id, bay_number, label )
            `;

            let { data: apptData, error: insertErr } = await supabase.from('appointments').insert(payload).select(selectCols).single();
            if (insertErr && String(insertErr.message || '').toLowerCase().includes('bay_hold_end')) {
              const { bay_hold_end: _ignored, ...withoutHold } = payload;
              ({ data: apptData, error: insertErr } = await supabase.from('appointments').insert(withoutHold).select(selectCols).single());
            }

            if (insertErr) {
              if (isExclusionViolation(insertErr)) {
                const err: any = new Error('That time slot was just taken. Please choose another slot or bay.');
                err.status = 409;
                throw err;
              }
              throw insertErr;
            }

            if (apptData) {
              (apptData as any).vehicle_size = vItem.vehicle_size;
              (apptData as any).services_list = vItem.services;
              (apptData as any).multi_service_total_price = vItem.subtotal;
              (apptData as any).group_booking_id = groupBookingId;
              createdAppointments.push(apptData);
            }
          }

          return createdAppointments[0];
        });
      } catch (lockErr: any) {
        if (lockErr?.status === 409) {
          return res.status(409).json({ error: lockErr.message });
        }
        throw lockErr;
      }

      // Auto-queue each created appointment in live queue with coordinated sequential positions
      try {
        const { data: lastInQueue } = await supabase
          .from('queue')
          .select('queue_position')
          .eq('shop_id', shop_id)
          .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
          .order('queue_position', { ascending: false })
          .limit(1)
          .maybeSingle();

        let currentMaxPos = lastInQueue?.queue_position ?? 0;

        for (const apptItem of createdAppointments) {
          try {
            currentMaxPos += 1;
            await supabase.from('queue').insert({
              shop_id,
              appointment_id: apptItem.appointment_id,
              queue_position: currentMaxPos,
              entry_type: 'appointment',
              queue_status: 'waiting',
            });
            console.log(`[AutoQueue] Added Appt ${apptItem.appointment_id} to position ${currentMaxPos}`);
          } catch (itemErr) {
            console.error(`[AutoQueue Error] Failed to auto-queue appt ${apptItem.appointment_id}:`, itemErr);
          }
        }
      } catch (queueErr) {
        console.error('[AutoQueue Error] Failed to fetch queue position:', queueErr);
      }

      // Send notifications to Customer & Shop Owner
      try {
        const shopName = (primaryAppointment?.shop_profiles as any)?.shop_name || 'the shop';
        const platesList = vehiclesBreakdown.map((v) => v.plate_number).join(', ');
        const vehicleDesc = vehiclesBreakdown.length > 1
          ? `${vehiclesBreakdown.length} vehicles (${platesList})`
          : `${vehiclesBreakdown[0].plate_number}`;

        // 1. Customer Notification
        await createNotification(
          req.user!.user_id,
          'Booking confirmed',
          `Your appointment for ${vehicleDesc} at ${shopName} for ${dayName} at ${timeStr} is confirmed.`,
          'appointment',
          'customer'
        );

        // 2. Owner Notification
        const { data: shopRow } = await supabase
          .from('shop_profiles')
          .select('business_id')
          .eq('shop_id', shop_id)
          .maybeSingle();

        if (shopRow?.business_id) {
          const { data: biz } = await supabase
            .from('approved_business_records')
            .select('owner_id')
            .eq('business_id', shopRow.business_id)
            .maybeSingle();

          if (biz?.owner_id) {
            const { data: ownerProf } = await supabase
              .from('owner_profile')
              .select('user_id')
              .eq('owner_id', biz.owner_id)
              .maybeSingle();

            if (ownerProf?.user_id) {
              await createNotification(
                ownerProf.user_id,
                'New booking received',
                `New booking for ${vehicleDesc} on ${dayName} at ${timeStr} (Total: ₱${grandTotalPrice}).`,
                'appointment',
                'owner'
              );
            }
          }
        }
      } catch (notifyErr) {
        console.warn('[Bookings] Creation notification error:', notifyErr);
      }

      void AuditService.log({
        action_type: 'BOOKING_CREATED',
        actor_id: req.user!.user_id,
        actor_role: 'customer',
        target_id: primaryAppointment.appointment_id,
        target_type: 'appointments',
        details: {
          shop_id,
          group_booking_id: groupBookingId,
          total_vehicles: vehiclesBreakdown.length,
          total_price: grandTotalPrice,
          scheduled_datetime: primaryAppointment.scheduled_datetime,
          points_to_redeem: pointsToRedeem,
        },
        severity: 'info',
      });

      res.status(201).json({
        success: true,
        appointment: primaryAppointment,
        group_booking_id: groupBookingId,
        appointments: createdAppointments,
        total_price: grandTotalPrice,
        total_duration: compositeDuration,
        vehicles: vehiclesBreakdown,
        points_redeemed: pointsToRedeem,
      });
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
          vehicle_model,
          vehicle_color,
          notes,
          created_at,
          updated_at,
          payment_method,
          points_spent,
          points_to_redeem,
          bay_id,
          shop_profiles ( shop_id, shop_name, shop_address, contact_number, latitude, longitude ),
          services ( service_id, service_name, price, estimated_duration_minutes, reward_points ),
          shop_bays ( bay_id, bay_number, label ),
          queue ( queue_id, queue_position, queue_status, joined_at, grace_period_ends_at )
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
      // Expose customer_id on each row so the mobile app can start live GPS broadcast.
      // Also expose grace_period_ends_at (scheduled + 5 min) for the on-screen countdown.
      for (const appt of appointments) {
        enrichAppointmentWithMultiServices(appt);
        appt.customer_id = customer_id;
        const scheduledMs = new Date(appt.scheduled_datetime).getTime();
        const defaultGrace = Number.isFinite(scheduledMs)
          ? new Date(scheduledMs + 5 * 60 * 1000).toISOString()
          : null;
        let queueGrace: string | null = null;
        let queueStatus: string | null = null;
        const q = appt.queue;
        if (Array.isArray(q) && q.length > 0) {
          queueGrace = q[0]?.grace_period_ends_at ?? null;
          queueStatus = q[0]?.queue_status ?? null;
        } else if (q && typeof q === 'object') {
          queueGrace = (q as any).grace_period_ends_at ?? null;
          queueStatus = (q as any).queue_status ?? null;
        }
        appt.grace_period_ends_at = queueGrace || defaultGrace;
        appt.queue_status = queueStatus;
        appt.can_arrive =
          ['booked', 'confirmed'].includes(String(appt.status)) &&
          (!queueStatus || queueStatus === 'waiting');
      }

      const legacyFeedbackClaims = await buildLegacyFeedbackClaims(appointments, customer_id);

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
              .select('service_record_id, final_amount_paid, discount_amount, points_redeemed, original_price, points_granted, service_start_time, service_end_time, employee_id')
              .eq('queue_id', queueId)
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
            appt.service_start_time = svcRec.service_start_time ?? null;
            appt.service_end_time = svcRec.service_end_time ?? null;

            // Resolve staff who actually performed the service (lead + team)
            // for display in the customer's "View Details" sheet.
            appt.assigned_staff = await resolveStaffForBooking(
              queueId,
              (svcRec as any).employee_id ?? null
            );

            appt.has_feedback =
              (await appointmentHasFeedback(appt.appointment_id, svcRec.service_record_id)) ||
              legacyFeedbackClaims.get(appt.appointment_id) === true;
          } else {
            appt.service_record_id = `pending_${appt.appointment_id}`;

            // No service_records row yet (e.g. legacy completion or insert
            // skipped because no active employee was available). Compute the
            // full receipt from the customer-locked points_to_redeem so the
            // Service Summary stays internally consistent (Base − Discount =
            // Total). Without this, the UI would show the un-discounted base
            // price as Total Paid and a discount line that doesn't subtract.
            const basePrice = Number(appt.multi_service_total_price) || Number(appt.services?.price) || 0;
            const lockedRedeem = Math.min(Number(appt.points_to_redeem) || 0, 100);
            const fallbackDiscount = basePrice * (lockedRedeem / 1000);
            const grantedPoints = Number(appt.services?.reward_points) || 1;

            appt.original_price    = basePrice;
            appt.discount_amount   = fallbackDiscount;
            appt.points_redeemed   = lockedRedeem;
            appt.points_granted    = grantedPoints;
            appt.final_amount_paid = Math.max(0, basePrice - fallbackDiscount);
            appt.assigned_staff    = await resolveStaffForBooking(queueId, null);

            appt.has_feedback =
              (await appointmentHasFeedback(appt.appointment_id)) ||
              legacyFeedbackClaims.get(appt.appointment_id) === true;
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
        .select('appointment_id, status, shop_id, scheduled_datetime')
        .eq('appointment_id', appointment_id)
        .eq('customer_id', customer_id)
        .maybeSingle();

      if (!existing) {
        return res.status(404).json({ error: 'Booking not found' });
      }

      if (!['booked', 'confirmed'].includes(existing.status)) {
        return res.status(409).json({ error: `Cannot cancel a booking that is already ${existing.status}` });
      }

      if (existing.scheduled_datetime) {
        const scheduledDate = parseShopLocalDateTime(existing.scheduled_datetime);
        if (!Number.isNaN(scheduledDate.getTime())) {
          const diffMs = scheduledDate.getTime() - Date.now();
          if (diffMs <= 60 * 60 * 1000) {
            return res.status(409).json({
              error: 'Cannot cancel an appointment with 1 hour or less remaining before the scheduled time.',
            });
          }
        }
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
// POST /api/bookings/:appointment_id/arrive
// Customer taps "I Have Arrived" — marks queue On Site (called) and clears grace.
// ───────────────────────────────────────────────────────────────────────────
router.post(
  '/:appointment_id/arrive',
  authMiddleware,
  roleMiddleware(['customer']),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const { appointment_id } = req.params;

      let apptQuery = supabase
        .from('appointments')
        .select('appointment_id, shop_id, status, scheduled_datetime, customer_id, notes')
        .eq('appointment_id', appointment_id);

      if (req.user?.role !== 'admin' && customer_id) {
        apptQuery = apptQuery.eq('customer_id', customer_id);
      }

      const { data: appt, error: apptErr } = await apptQuery.maybeSingle();

      if (apptErr) throw apptErr;
      if (!appt) return res.status(404).json({ error: 'Booking not found' });

      if (['cancelled', 'voided', 'completed', 'done'].includes(String(appt.status))) {
        return res.status(400).json({
          error: 'Cannot mark arrival for a booking that is already ' + appt.status,
        });
      }
      const { data: existingQueue } = await supabase
        .from('queue')
        .select('queue_id, queue_status, queue_position')
        .eq('appointment_id', appointment_id)
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
        .order('joined_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingQueue && ['called', 'in_service', 'drying'].includes(existingQueue.queue_status)) {
        return res.json({
          success: true,
          message: 'You are already marked as arrived',
          queue: existingQueue,
        });
      }

      let queueRow = existingQueue;
      if (!queueRow) {
        const { data: lastPos } = await supabase
          .from('queue')
          .select('queue_position')
          .eq('shop_id', appt.shop_id)
          .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
          .order('queue_position', { ascending: false })
          .limit(1)
          .maybeSingle();

        const nextPosition = (lastPos?.queue_position ?? 0) + 1;
        const graceEnd = new Date(
          new Date(appt.scheduled_datetime).getTime() + 5 * 60 * 1000
        ).toISOString();

        const { data: inserted, error: insertErr } = await supabase
          .from('queue')
          .insert({
            shop_id: appt.shop_id,
            appointment_id,
            queue_position: nextPosition,
            entry_type: 'appointment',
            queue_status: 'waiting',
            grace_period_ends_at: graceEnd,
          })
          .select('queue_id, queue_status, queue_position')
          .single();

        if (insertErr) throw insertErr;
        queueRow = inserted;
      }

      const { data: updated, error: updateErr } = await supabase
        .from('queue')
        .update({
          queue_status: 'called',
          grace_period_ends_at: null,
        })
        .eq('queue_id', queueRow!.queue_id)
        .select()
        .single();

      if (updateErr) throw updateErr;

      let updatedNotes = setNoteTag(String(appt.notes || ''), /\[ArrivalStatus:\s*[^\]]+\]/i, '[ArrivalStatus: arrived]');
      updatedNotes = setNoteTag(updatedNotes, /\[ArrivedAt:\s*[^\]]+\]/i, `[ArrivedAt: ${new Date().toISOString()}]`);

      await supabase
        .from('appointments')
        .update({ status: 'confirmed', notes: updatedNotes, updated_at: new Date().toISOString() })
        .eq('appointment_id', appointment_id);

      // If this appointment belongs to a multi-vehicle group booking, mark all siblings arrived too
      const groupMatch = String(appt.notes || '').match(/\[Group:\s*([a-f0-9\-]+)\]/i);
      if (groupMatch) {
        const groupId = groupMatch[1];
        try {
          const { data: siblingAppts } = await supabase
            .from('appointments')
            .select('appointment_id, notes')
            .eq('shop_id', appt.shop_id)
            .ilike('notes', `%[Group: ${groupId}]%`)
            .in('status', ['booked', 'confirmed'])
            .neq('appointment_id', appointment_id);

          if (siblingAppts && siblingAppts.length > 0) {
            for (const sib of siblingAppts) {
              let sibNotes = setNoteTag(String(sib.notes || ''), /\[ArrivalStatus:\s*[^\]]+\]/i, '[ArrivalStatus: arrived]');
              sibNotes = setNoteTag(sibNotes, /\[ArrivedAt:\s*[^\]]+\]/i, `[ArrivedAt: ${new Date().toISOString()}]`);
              await supabase
                .from('appointments')
                .update({ status: 'confirmed', notes: sibNotes, updated_at: new Date().toISOString() })
                .eq('appointment_id', sib.appointment_id);

              await supabase
                .from('queue')
                .update({ queue_status: 'called', grace_period_ends_at: null })
                .eq('appointment_id', sib.appointment_id)
                .in('queue_status', ['waiting']);
            }
          }
        } catch (sibErr) {
          console.warn('[Arrive Group Sibling Update] Non-fatal error:', sibErr);
        }
      }

      // Notify shop owner
      try {
        const { data: shop } = await supabase
          .from('shop_profiles')
          .select('shop_name, business_id')
          .eq('shop_id', appt.shop_id)
          .maybeSingle();
        if (shop?.business_id) {
          const { data: business } = await supabase
            .from('approved_business_records')
            .select('owner_id')
            .eq('business_id', shop.business_id)
            .maybeSingle();
          if (business?.owner_id) {
            const { data: owner } = await supabase
              .from('owner_profile')
              .select('user_id')
              .eq('owner_id', business.owner_id)
              .maybeSingle();
            if (owner?.user_id) {
              await createNotification(
                owner.user_id,
                'Customer arrived',
                `A customer marked "I Have Arrived" at ${shop.shop_name || 'your shop'}.`,
                'queue',
                'owner'
              );
            }
          }
        }
      } catch (notifyErr) {
        console.warn('Arrive notify owner failed (non-fatal):', notifyErr);
      }

      res.json({
        success: true,
        message: 'You have been marked as On Site',
        queue: updated,
      });
    } catch (error: any) {
      console.error('Customer arrive error:', error);
      res.status(500).json({ error: error.message || 'Failed to mark arrival' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PATCH /api/bookings/:appointment_id/arrival-status
// Customer updates arrival status: 'on_the_way', 'arrived', or 'running_late'.
// ───────────────────────────────────────────────────────────────────────────
router.patch(
  '/:appointment_id/arrival-status',
  authMiddleware,
  roleMiddleware(['customer']),
  validateRequest(UpdateArrivalStatusSchema),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const { appointment_id } = req.params;
      const {
        arrival_status,
        late_reason,
        late_comments,
        estimated_arrival_time,
        contact_preference,
        person_contacted,
      } = req.body;

      let apptQuery = supabase
        .from('appointments')
        .select(`
          appointment_id,
          shop_id,
          status,
          scheduled_datetime,
          customer_id,
          plate_number,
          vehicle_type,
          vehicle_model,
          notes,
          shop_profiles ( shop_name, business_id, contact_number )
        `)
        .eq('appointment_id', appointment_id);

      if (req.user?.role !== 'admin' && customer_id) {
        apptQuery = apptQuery.eq('customer_id', customer_id);
      }

      const { data: appt, error: apptErr } = await apptQuery.maybeSingle();
      if (apptErr) throw apptErr;
      if (!appt) return res.status(404).json({ error: 'Booking not found' });

      if (['cancelled', 'voided', 'completed', 'done'].includes(String(appt.status))) {
        return res.status(400).json({
          error: `Cannot update arrival status for a booking that is ${appt.status}`,
        });
      }

      let updatedNotes = String(appt.notes || '');
      const nowIso = new Date().toISOString();

      if (arrival_status === 'on_the_way') {
        updatedNotes = setNoteTag(updatedNotes, /\[ArrivalStatus:\s*[^\]]+\]/i, '[ArrivalStatus: on_the_way]');
      } else if (arrival_status === 'arrived') {
        updatedNotes = setNoteTag(updatedNotes, /\[ArrivalStatus:\s*[^\]]+\]/i, '[ArrivalStatus: arrived]');
        updatedNotes = setNoteTag(updatedNotes, /\[ArrivedAt:\s*[^\]]+\]/i, `[ArrivedAt: ${nowIso}]`);
        // If in queue, mark called / clear grace
        await supabase
          .from('queue')
          .update({ queue_status: 'called', grace_period_ends_at: null })
          .eq('appointment_id', appointment_id)
          .eq('queue_status', 'waiting');
      } else if (arrival_status === 'running_late') {
        const lateReport = {
          reason: late_reason || 'Delay',
          comments: late_comments || '',
          person_contacted: person_contacted || '',
          estimated_arrival_time: estimated_arrival_time || '',
          contact_preference: contact_preference || '',
          reported_at: nowIso,
        };
        updatedNotes = setNoteTag(updatedNotes, /\[ArrivalStatus:\s*[^\]]+\]/i, '[ArrivalStatus: running_late]');
        updatedNotes = setNoteTag(updatedNotes, /\[LateReport:\s*\{.*?\}\]/, `[LateReport: ${JSON.stringify(lateReport)}]`);
      }

      const { error: updateNotesErr } = await supabase
        .from('appointments')
        .update({ notes: updatedNotes, updated_at: nowIso })
        .eq('appointment_id', appointment_id);

      if (updateNotesErr) throw updateNotesErr;

      // Sync arrival status across all vehicles in the same group booking
      const groupMatchArrival = String(appt.notes || '').match(/\[Group:\s*([a-f0-9\-]+)\]/i);
      if (groupMatchArrival) {
        const groupId = groupMatchArrival[1];
        try {
          const { data: siblingAppts } = await supabase
            .from('appointments')
            .select('appointment_id, notes')
            .eq('shop_id', appt.shop_id)
            .ilike('notes', `%[Group: ${groupId}]%`)
            .in('status', ['booked', 'confirmed'])
            .neq('appointment_id', appointment_id);

          if (siblingAppts && siblingAppts.length > 0) {
            for (const sib of siblingAppts) {
              let sibNotes = setNoteTag(String(sib.notes || ''), /\[ArrivalStatus:\s*[^\]]+\]/i, `[ArrivalStatus: ${arrival_status}]`);
              if (arrival_status === 'arrived') {
                sibNotes = setNoteTag(sibNotes, /\[ArrivedAt:\s*[^\]]+\]/i, `[ArrivedAt: ${nowIso}]`);
                await supabase
                  .from('queue')
                  .update({ queue_status: 'called', grace_period_ends_at: null })
                  .eq('appointment_id', sib.appointment_id)
                  .eq('queue_status', 'waiting');
              }
              await supabase
                .from('appointments')
                .update({ notes: sibNotes, updated_at: nowIso })
                .eq('appointment_id', sib.appointment_id);
            }
          }
        } catch (syncErr) {
          console.warn('[Sync Arrival Status Group] Non-fatal error:', syncErr);
        }
      }

      // Notify owner
      try {
        const shop: any = appt.shop_profiles;
        if (shop?.business_id) {
          const { data: business } = await supabase
            .from('approved_business_records')
            .select('owner_id')
            .eq('business_id', shop.business_id)
            .maybeSingle();
          if (business?.owner_id) {
            const { data: owner } = await supabase
              .from('owner_profile')
              .select('user_id')
              .eq('owner_id', business.owner_id)
              .maybeSingle();
            if (owner?.user_id) {
              const carInfo = `${appt.plate_number || ''} ${appt.vehicle_model || appt.vehicle_type || ''}`.trim();
              if (arrival_status === 'on_the_way') {
                await createNotification(
                  owner.user_id,
                  'Customer On The Way',
                  `A customer is on the way for appointment (${carInfo}) at ${shop.shop_name || 'your shop'}.`,
                  'queue',
                  'owner'
                );
              } else if (arrival_status === 'arrived') {
                await createNotification(
                  owner.user_id,
                  'Customer Arrived',
                  `A customer has arrived for appointment (${carInfo}) at ${shop.shop_name || 'your shop'}.`,
                  'queue',
                  'owner'
                );
              } else if (arrival_status === 'running_late') {
                await createNotification(
                  owner.user_id,
                  'Customer Running Late',
                  `Customer reported running late for ${carInfo}. Reason: ${late_reason || 'Delay'}. Est Arrival: ${estimated_arrival_time || 'Soon'}. Note: Standard 5-minute policy applies unless an exception is approved.`,
                  'appointment',
                  'owner'
                );
              }
            }
          }
        }
      } catch (notifyErr) {
        console.warn('[arrival-status] notify owner error:', notifyErr);
      }

      const returnMsg =
        arrival_status === 'running_late'
          ? 'Late notification submitted. Note: Submitting this notice does not automatically extend the 5-minute grace period without shop approval.'
          : arrival_status === 'arrived'
          ? 'Arrival confirmed. The shop has been notified.'
          : 'Arrival status updated: On the Way.';

      return res.json({
        success: true,
        arrival_status,
        message: returnMsg,
      });
    } catch (error: any) {
      console.error('Update arrival status error:', error);
      return res.status(500).json({ error: error.message || 'Failed to update arrival status' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// POST /api/bookings/:appointment_id/approve-lateness-exception
// Shop Owner or Staff approves a grace period exception for a late customer.
// ───────────────────────────────────────────────────────────────────────────
router.post(
  '/:appointment_id/approve-lateness-exception',
  authMiddleware,
  roleMiddleware(['owner', 'admin']),
  validateRequest(ApproveLatenessExceptionSchema),
  async (req: Request, res: Response) => {
    try {
      const { appointment_id } = req.params;
      const { additional_minutes, reason } = req.body;

      const { data: appt, error: apptErr } = await supabase
        .from('appointments')
        .select(`
          appointment_id,
          shop_id,
          status,
          scheduled_datetime,
          customer_id,
          plate_number,
          vehicle_model,
          notes,
          customer_profile ( user_id, full_name ),
          shop_profiles ( shop_name, business_id )
        `)
        .eq('appointment_id', appointment_id)
        .maybeSingle();

      if (apptErr) throw apptErr;
      if (!appt) return res.status(404).json({ error: 'Appointment not found' });

      // If owner, verify they own this shop
      if (req.user!.role === 'owner') {
        const ownerShopId = await getOwnerShopId(req.user!.user_id);
        if (ownerShopId !== appt.shop_id) {
          return res.status(403).json({ error: 'Unauthorized: this appointment belongs to another shop' });
        }
      }

      if (['cancelled', 'voided', 'completed', 'done'].includes(String(appt.status))) {
        return res.status(400).json({
          error: `Cannot approve exception for an appointment that is ${appt.status}`,
        });
      }

      // Compute new extended grace period
      const scheduledMs = new Date(appt.scheduled_datetime).getTime();
      const baseMs = Math.max(scheduledMs, Date.now());
      const extendedGraceMs = baseMs + Number(additional_minutes) * 60 * 1000;
      const extendedGraceIso = new Date(extendedGraceMs).toISOString();

      const { data: callerUser } = await supabase
        .from('users')
        .select('email')
        .eq('user_id', req.user!.user_id)
        .maybeSingle();

      const approverName = callerUser?.email ? callerUser.email.split('@')[0] : 'Shop Management';

      const graceException = {
        approved: true,
        approved_by: approverName,
        approved_at: new Date().toISOString(),
        reason: reason.trim(),
        additional_minutes: Number(additional_minutes),
        extended_grace_ends_at: extendedGraceIso,
      };

      let updatedNotes = String(appt.notes || '');
      updatedNotes = setNoteTag(
        updatedNotes,
        /\[GraceException:\s*\{.*?\}\]/,
        `[GraceException: ${JSON.stringify(graceException)}]`
      );

      const { error: updateErr } = await supabase
        .from('appointments')
        .update({ notes: updatedNotes, updated_at: new Date().toISOString() })
        .eq('appointment_id', appointment_id);

      if (updateErr) throw updateErr;

      // Update queue grace period if entry exists
      await supabase
        .from('queue')
        .update({ grace_period_ends_at: extendedGraceIso })
        .eq('appointment_id', appointment_id)
        .in('queue_status', ['waiting', 'called']);

      // Notify customer
      const customerUserId = (appt.customer_profile as any)?.user_id;
      if (customerUserId) {
        const shopName = (appt.shop_profiles as any)?.shop_name || 'Car Wash';
        const formattedTime = new Date(extendedGraceIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        await createNotification(
          customerUserId,
          'Lateness Exception Approved',
          `${shopName} approved your late notice. Your arrival grace period is extended until ${formattedTime}.`,
          'appointment',
          'customer'
        );
      }

      await AuditService.log({
        action_type: 'LATENESS_EXCEPTION_APPROVED',
        actor_id: req.user!.user_id,
        actor_role: req.user!.role,
        target_id: String(appointment_id),
        target_type: 'appointments',
        details: {
          additional_minutes,
          reason,
          extended_grace_ends_at: extendedGraceIso,
          shop_id: appt.shop_id,
        },
        severity: 'info',
      });

      return res.json({
        success: true,
        message: `Exception approved. Grace period extended until ${new Date(extendedGraceIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
        extended_grace_ends_at: extendedGraceIso,
        grace_exception: graceException,
      });
    } catch (error: any) {
      console.error('Approve exception error:', error);
      return res.status(500).json({ error: error.message || 'Failed to approve exception' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PATCH /api/bookings/:appointment_id/reschedule
// Customer changes date/time (and optional bay) for an active booking.
// Does NOT change service, payment, loyalty, or queue position.
// ───────────────────────────────────────────────────────────────────────────
router.patch(
  '/:appointment_id/reschedule',
  authMiddleware,
  roleMiddleware(['customer']),
  validateRequest(RescheduleBookingSchema),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const { appointment_id } = req.params;
      const { scheduled_datetime, bay_id: requestedBayIdRaw } = req.body;
      const requestedBayId =
        typeof requestedBayIdRaw === 'string' && requestedBayIdRaw.trim()
          ? requestedBayIdRaw.trim()
          : null;

      const { data: existing, error: fetchErr } = await supabase
        .from('appointments')
        .select(`
          appointment_id,
          customer_id,
          shop_id,
          service_id,
          status,
          scheduled_datetime,
          bay_id,
          payment_method,
          points_spent,
          points_to_redeem,
          notes,
          services ( service_id, service_name, estimated_duration_minutes ),
          shop_profiles ( shop_id, shop_name )
        `)
        .eq('appointment_id', appointment_id)
        .eq('customer_id', customer_id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) {
        return res.status(404).json({ error: 'Booking not found' });
      }

      if (!['booked', 'confirmed'].includes(existing.status)) {
        return res.status(409).json({
          error: `Cannot reschedule a booking that is already ${existing.status}`,
        });
      }

      if (existing.scheduled_datetime) {
        const currentScheduled = parseShopLocalDateTime(existing.scheduled_datetime);
        if (!Number.isNaN(currentScheduled.getTime())) {
          const diffMs = currentScheduled.getTime() - Date.now();
          if (diffMs <= 60 * 60 * 1000) {
            return res.status(409).json({
              error: 'Cannot reschedule an appointment with 1 hour or less remaining before the scheduled time.',
            });
          }
        }
      }

      const { data: queueRow } = await supabase
        .from('queue')
        .select('queue_id, queue_status')
        .eq('appointment_id', appointment_id)
        .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
        .maybeSingle();

      if (queueRow && ['called', 'in_service'].includes(queueRow.queue_status)) {
        return res.status(409).json({
          error: 'Cannot reschedule while your vehicle is being called or is already in service',
        });
      }

      const shop_id = existing.shop_id as string;
      const service: any = Array.isArray((existing as any).services)
        ? (existing as any).services[0]
        : (existing as any).services;
      const shopName =
        (existing as any).shop_profiles?.shop_name ?? 'the car wash';
      const serviceDuration = getBookedServiceDuration(existing.notes, service?.estimated_duration_minutes ?? 60);

      const scheduledDate = parseShopLocalDateTime(scheduled_datetime);
      if (Number.isNaN(scheduledDate.getTime())) {
        return res.status(400).json({ error: 'Invalid scheduled_datetime' });
      }
      if (scheduledDate <= new Date()) {
        return res.status(400).json({ error: 'Scheduled time must be in the future' });
      }

      const maxDate = new Date();
      maxDate.setDate(maxDate.getDate() + 30);
      if (scheduledDate > maxDate) {
        return res.status(400).json({ error: 'Booking cannot be more than 30 days in advance' });
      }

      const prevScheduled = new Date(existing.scheduled_datetime);
      if (Math.abs(scheduledDate.getTime() - prevScheduled.getTime()) < 60_000) {
        return res.json({
          success: true,
          message: 'Booking time unchanged',
          appointment: existing,
        });
      }

      const { dayOfWeek, timeVal: scheduledTimeVal } = getShopLocalDayAndTime(scheduledDate);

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
        const openRaw = hours.open_time || hours.opening_time;
        const closeRaw = hours.close_time || hours.closing_time;
        if (openRaw && closeRaw) {
          const [openH, openM] = String(openRaw).split(':').map(Number);
          const [closeH, closeM] = String(closeRaw).split(':').map(Number);
          const openVal = openH * 100 + openM;
          const closeVal = closeH * 100 + closeM;
          if (scheduledTimeVal < openVal || scheduledTimeVal > closeVal) {
            return res.status(400).json({
              error: `Shop is only open between ${openRaw} and ${closeRaw}`,
            });
          }
        }
      }

      const { washingBays, bufferMinutes } = await getShopBaySettings(supabase, shop_id);
      const newStart = scheduledDate;
      const newEnd = holdEndForJob(newStart, serviceDuration, bufferMinutes);

      const windowStart = new Date(newStart.getTime() - 24 * 3600000);
      const blocks = applySchedulingBuffer(
        await collectBayOccupancy(supabase, shop_id, windowStart, newEnd, {
          appointment_id: appointment_id as string,
        }),
        bufferMinutes
      );
      const overlappingCount = countOverlappingBlocks(blocks, newStart, newEnd);

      if (overlappingCount >= washingBays) {
        return res.status(409).json({
          error: `All ${washingBays} washing bay(s) are occupied during this time. Please choose a different slot.`,
        });
      }

      const slotStart = new Date(scheduledDate.getTime() - 30 * 60000).toISOString();
      const slotEnd = new Date(scheduledDate.getTime() + 30 * 60000).toISOString();

      const { data: conflicts } = await supabase
        .from('appointments')
        .select('appointment_id, plate_number')
        .eq('customer_id', customer_id)
        .neq('appointment_id', appointment_id)
        .gte('scheduled_datetime', slotStart)
        .lte('scheduled_datetime', slotEnd)
        .in('status', ['booked', 'confirmed', 'in_progress']);

      if (conflicts && conflicts.length > 0) {
        const curPlate = ((existing as any)?.plate_number || '').trim().toUpperCase().replace(/\s+/g, '');
        const duplicatePlate = conflicts.find((c: any) => {
          const cPlate = (c.plate_number || '').trim().toUpperCase().replace(/\s+/g, '');
          return curPlate && cPlate && curPlate === cPlate;
        });
        if (duplicatePlate || !curPlate) {
          return res.status(409).json({
            error: 'You already have another booking for this vehicle during this time slot. Please choose a different time.',
          });
        }
      }

      const bayHoldEnd = holdEndForJob(scheduledDate, serviceDuration, bufferMinutes);

      let updated: any = null;
      try {
        updated = await withShopBayLock(shop_id, async () => {
          const assignedBayId = await assignBayForInterval(
            supabase,
            shop_id,
            scheduledDate,
            serviceDuration,
            {
              preferredBayId: requestedBayId ?? existing.bay_id ?? null,
              requirePreferred: Boolean(requestedBayId),
              exclude: { appointment_id: appointment_id as string },
            }
          );

          const bayRows = await ensureShopBaysSynced(supabase, shop_id, washingBays);
          if (bayRows.length > 0 && !assignedBayId) {
            const err: any = new Error(
              requestedBayId
                ? 'That washing bay is no longer available for this time. Please pick another bay or slot.'
                : 'No washing bay is available for this time. Please choose a different slot.'
            );
            err.status = 409;
            throw err;
          }

          const payload: Record<string, unknown> = {
            scheduled_datetime: scheduledDate.toISOString(),
            updated_at: new Date().toISOString(),
            ...(assignedBayId
              ? { bay_id: assignedBayId, bay_hold_end: bayHoldEnd.toISOString() }
              : { bay_id: null }),
          };

          const selectCols = `
            appointment_id,
            status,
            scheduled_datetime,
            bay_id,
            vehicle_type,
            plate_number,
            notes,
            updated_at,
            payment_method,
            points_spent,
            points_to_redeem,
            shop_profiles ( shop_id, shop_name, shop_address, contact_number ),
            services ( service_id, service_name, price, estimated_duration_minutes ),
            shop_bays ( bay_id, bay_number, label )
          `;

          let { data, error } = await supabase
            .from('appointments')
            .update(payload)
            .eq('appointment_id', appointment_id)
            .select(selectCols)
            .single();

          if (error && String(error.message || '').toLowerCase().includes('bay_hold_end')) {
            const { bay_hold_end: _ignored, ...withoutHold } = payload;
            ({ data, error } = await supabase
              .from('appointments')
              .update(withoutHold)
              .eq('appointment_id', appointment_id)
              .select(selectCols)
              .single());
          }

          if (error) {
            if (isExclusionViolation(error)) {
              const err: any = new Error(
                'That time slot was just taken. Please choose another slot or bay.'
              );
              err.status = 409;
              throw err;
            }
            throw error;
          }
          return data;
        });
      } catch (lockErr: any) {
        if (lockErr?.status === 409) {
          return res.status(409).json({ error: lockErr.message });
        }
        throw lockErr;
      }

      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dayName = days[scheduledDate.getDay()];
      const timeStr = scheduledDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const customerMsg = `Your appointment at ${shopName} is now ${dayName} at ${timeStr}.`;

      await createNotification(
        req.user!.user_id,
        'Booking rescheduled',
        customerMsg,
        'appointment',
        'customer'
      );

      try {
        const { data: shopRow } = await supabase
          .from('shop_profiles')
          .select('business_id')
          .eq('shop_id', shop_id)
          .maybeSingle();
        if (shopRow?.business_id) {
          const { data: biz } = await supabase
            .from('approved_business_records')
            .select('owner_id')
            .eq('business_id', shopRow.business_id)
            .maybeSingle();
          if (biz?.owner_id) {
            const { data: ownerProf } = await supabase
              .from('owner_profile')
              .select('user_id')
              .eq('owner_id', biz.owner_id)
              .maybeSingle();
            if (ownerProf?.user_id) {
              await createNotification(
                ownerProf.user_id,
                'Customer rescheduled booking',
                `An appointment was moved to ${dayName} at ${timeStr}.`,
                'appointment',
                'owner'
              );
            }
          }
        }
      } catch (notifyErr) {
        console.warn('[Reschedule] Owner notification failed (non-fatal):', notifyErr);
      }

      void AuditService.log({
        action_type: 'BOOKING_RESCHEDULED',
        actor_id: req.user!.user_id,
        actor_role: 'customer',
        target_id: appointment_id as string,
        target_type: 'appointments',
        details: {
          shop_id,
          previous_scheduled_datetime: existing.scheduled_datetime,
          new_scheduled_datetime: updated.scheduled_datetime,
        },
        severity: 'info',
      });

      res.json({ success: true, message: customerMsg, appointment: updated });
    } catch (error: any) {
      console.error('Reschedule booking error:', error);
      res.status(500).json({ error: error.message || 'Failed to reschedule booking' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// POST /api/bookings/recommendations
// Recommends compatible services, matching shops, dynamic pricing & duration
// ───────────────────────────────────────────────────────────────────────────
router.post('/recommendations', async (req: Request, res: Response) => {
  try {
    let userId: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader) {
      try {
        const token = authHeader.replace(/^Bearer\s+/i, '');
        const { data: { user } } = await supabase.auth.getUser(token);
        userId = user?.id || null;
      } catch {}
    }

    const { user_lat, user_lng, vehicles, desired_services, date } = req.body || {};
    const result = await getRecommendedShops({
      user_lat: typeof user_lat === 'number' ? user_lat : user_lat ? parseFloat(user_lat) : null,
      user_lng: typeof user_lng === 'number' ? user_lng : user_lng ? parseFloat(user_lng) : null,
      vehicles: Array.isArray(vehicles) ? vehicles : undefined,
      desired_services: Array.isArray(desired_services) ? desired_services : undefined,
      date: typeof date === 'string' ? date : null,
      user_id: userId,
    });
    res.json(result);
  } catch (err: any) {
    console.error('Smart recommendations error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate recommendations' });
  }
});

// ───────────────────────────────────────────────────────────────────────────
// GET /api/bookings/recommendations/catalog
// Distinct global service catalog across shops for Option B (Service First)
// ───────────────────────────────────────────────────────────────────────────
router.get('/recommendations/catalog', async (_req: Request, res: Response) => {
  try {
    const result = await getGlobalServiceCatalog();
    res.json(result);
  } catch (err: any) {
    console.error('Global service catalog error:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch service catalog' });
  }
});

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

      const { data: shopRow } = await supabase
        .from('shop_profiles')
        .select('shop_id, manual_status')
        .eq('shop_id', shop_id)
        .maybeSingle();
      if (!shopRow) {
        return res.status(404).json({ error: 'Shop not found' });
      }

      const manualStatus = normalizeManualStatus((shopRow as any).manual_status);
      if (!shopAcceptsBookings(manualStatus)) {
        return res.json({
          shop_id,
          date: dateStr,
          slots: [],
          accepting_bookings: false,
          reason: 'busy',
        });
      }

      // Fetch service duration or custom duration override
      let estimatedDuration = 60;
      const durationOverride = parseInt(
        (req.query.duration_minutes || req.query.duration || req.query.estimated_duration) as string,
        10
      );
      if (durationOverride > 0) {
        estimatedDuration = durationOverride;
      } else {
        const vehicleSize = req.query.vehicle_size as string | undefined;
        if (serviceId) {
          const { data: service } = await supabase
            .from('services')
            .select('service_id, estimated_duration_minutes, service_description, price')
            .eq('service_id', serviceId)
            .single();
          if (service) {
            const resolved = resolveServicePricingAndDuration(service, vehicleSize);
            estimatedDuration = resolved.duration_minutes;
          }
        }
      }

      const slots = await getAvailableSlots(
        supabase,
        shop_id as string,
        dateStr,
        60,
        estimatedDuration,
        typeof req.query.exclude_appointment_id === 'string'
          ? req.query.exclude_appointment_id
          : undefined
      );
      res.json({ shop_id, date: dateStr, slots, accepting_bookings: true });
      return;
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

      for (const appt of (data ?? [])) {
        enrichAppointmentWithMultiServices(appt);
      }

      const pending = (data ?? []).filter(a => a.status === 'booked');
      const allConfirmed = (data ?? []).filter(a => ['confirmed', 'in_progress'].includes(a.status));

      // Tag each confirmed appointment with in_queue flag
      const confirmed: any[] = [];
      for (const appt of allConfirmed) {
        const { data: inQueue } = await supabase
          .from('queue')
          .select('queue_id, queue_status, queue_position')
          .eq('appointment_id', appt.appointment_id)
          .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
          .maybeSingle();

        (appt as any).in_queue = !!inQueue;
        (appt as any).queue_status = inQueue?.queue_status ?? null;
        (appt as any).queue_position = inQueue?.queue_position ?? null;
        confirmed.push(appt); // show all confirmed, let UI decide what to display
      }
      
      // Fetch walk-ins for history (column is entry_datetime, not created_at)
      const { data: walkinsHistory, error: walkinsHistoryErr } = await supabase
        .from('walk_ins')
        .select(`
          walkin_id,
          status,
          entry_datetime,
          customer_name,
          customer_contact,
          plate_number,
          vehicle_type,
          notes,
          services ( service_id, service_name, price, estimated_duration_minutes, reward_points )
        `)
        .eq('shop_id', shop_id)
        .in('status', ['completed', 'no_show'])
        .order('entry_datetime', { ascending: false });

      if (walkinsHistoryErr) {
        console.error('Get walk-in history error:', walkinsHistoryErr);
      }

      // Combine appointment history with walk-in history
      const apptHistory = (data ?? []).filter(a => ['completed', 'cancelled', 'no_show'].includes(a.status));
      
      // Transform walk-ins to look like appointments for UI consistency
      const transformedWalkins = (walkinsHistory ?? []).map(w => ({
        appointment_id: w.walkin_id,
        status: w.status,
        scheduled_datetime: w.entry_datetime,
        vehicle_type: w.vehicle_type,
        plate_number: w.plate_number,
        notes: w.notes,
        entry_datetime: w.entry_datetime,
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

      // Enrich history (appointments + walk-ins) with Service Summary / receipt fields.
      for (const appt of history) {
        await enrichHistoryWithServiceSummary(appt);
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
            .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
            .maybeSingle();

          if (!existingQ) {
            // Get next position
            const { data: lastPos } = await supabase
              .from('queue')
              .select('queue_position')
              .eq('shop_id', shop_id)
              .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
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
              appointment_id, customer_id, service_id, points_to_redeem, notes,
              services ( service_id, price, reward_points )
            `)
            .eq('appointment_id', appointment_id)
            .single();

          if (apptFull) {
            enrichAppointmentWithMultiServices(apptFull);
            const customerId = apptFull.customer_id as string | null;
            const serviceId  = apptFull.service_id  as string | null;
            const service: any = Array.isArray((apptFull as any).services)
              ? (apptFull as any).services[0]
              : (apptFull as any).services;

            const basePrice = Number(service?.price) || 0;
            const multiPrice = Number((apptFull as any)?.multi_service_total_price);
            const originalPrice = multiPrice > 0 ? multiPrice : basePrice;

            let servicePoints = 0;
            if (Array.isArray((apptFull as any)?.services_list) && (apptFull as any).services_list.length > 0) {
              servicePoints = (apptFull as any).services_list.reduce(
                (sum: number, s: any) => sum + (Number(s.reward_points) || 1),
                0
              );
            } else {
              servicePoints = Number(service?.reward_points) || 1;
            }
            let pointsRedeemed  = Number((apptFull as any).points_to_redeem) || 0;

            const { data: shopSettings } = await supabase
              .from('shop_profiles')
              .select('grants_reward_points, accepts_point_redemption')
              .eq('shop_id', shop_id)
              .maybeSingle();

            const pointsGranted = (shopSettings?.grants_reward_points === false) ? 0 : servicePoints;
            let discountAmount  = 0;

            // Lock-in the customer's redemption using THIS shop's wallet only
            if (shopSettings?.accepts_point_redemption !== false && customerId && pointsRedeemed > 0) {
              const rules = await getShopLoyaltyRules(shop_id);
              const balance = await getShopWalletBalance(customerId, shop_id);
              const maxRedeem = rules?.max_redeem_points ?? 100;
              const finalRedeem = capRedeemAmount(pointsRedeemed, balance, maxRedeem);
              discountAmount = rules
                ? computeRedeemDiscount(originalPrice, finalRedeem, rules)
                : originalPrice * (finalRedeem / 1000);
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
              const { data: svcRow } = await supabase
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
                })
                .select('service_record_id')
                .single();

              if (customerId && (pointsRedeemed > 0 || pointsGranted > 0)) {
                await applyGlobalServiceRewards({
                  customer_id: customerId,
                  shop_id,
                  pointsToGrant: pointsGranted,
                  pointsRedeemed,
                  service_record_id: svcRow?.service_record_id ?? null,
                });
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
          await createNotification(customerUserId, title, body, 'appointment', 'customer');
        }
      }

      // ── Audit log: owner-driven booking status changes
      if (status !== existing.status) {
        const actionType =
          status === 'completed' ? 'BOOKING_COMPLETED'
          : status === 'cancelled' ? 'BOOKING_CANCELLED'
          : status === 'confirmed' ? 'BOOKING_CONFIRMED'
          : status === 'in_progress' ? 'BOOKING_IN_PROGRESS'
          : 'BOOKING_STATUS_CHANGED';
        void AuditService.log({
          action_type: actionType,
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
