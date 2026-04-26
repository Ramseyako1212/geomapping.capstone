import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { createNotification } from './notifications';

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


// ── Helper: get customer_id from user_id ──────────────────────────────────
async function getCustomerId(user_id: string): Promise<string | null> {
  const { data } = await supabase
    .from('customer_profile')
    .select('customer_id')
    .eq('user_id', user_id)
    .maybeSingle();
  return data?.customer_id ?? null;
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
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const { shop_id, service_id, scheduled_datetime, vehicle_type, plate_number, notes } = req.body;

      if (!shop_id || !service_id || !scheduled_datetime) {
        return res.status(400).json({ error: 'shop_id, service_id, and scheduled_datetime are required' });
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

      // 2. Check Capacity (Parallel appointments at the same time)
      // For simplicity, we check if the number of active bookings in the same hour exceeds capacity
      const hourStart = new Date(scheduledDate);
      hourStart.setMinutes(0, 0, 0);
      const hourEnd = new Date(hourStart);
      hourEnd.setHours(hourEnd.getHours() + 1);

      const { count: concurrentBookings } = await supabase
        .from('appointments')
        .select('appointment_id', { count: 'exact', head: true })
        .eq('shop_id', shop_id)
        .gte('scheduled_datetime', hourStart.toISOString())
        .lt('scheduled_datetime', hourEnd.toISOString())
        .in('status', ['booked', 'confirmed', 'in_progress']);

      if (concurrentBookings && concurrentBookings >= (shop.queue_capacity || 5)) {
        return res.status(409).json({ error: 'This time slot is fully booked' });
      }

      // 3. Check for duplicate booking (same customer, same shop, same time slot)
      const slotStart = new Date(scheduledDate.getTime() - 30 * 60000).toISOString();
      const slotEnd = new Date(scheduledDate.getTime() + 30 * 60000).toISOString();

      const { count: conflictCount } = await supabase
        .from('appointments')
        .select('appointment_id', { count: 'exact', head: true })
        .eq('customer_id', customer_id)
        .eq('shop_id', shop_id)
        .gte('scheduled_datetime', slotStart)
        .lte('scheduled_datetime', slotEnd)
        .in('status', ['booked', 'confirmed', 'in_progress']);

      if (conflictCount && conflictCount > 0) {
        return res.status(409).json({ error: 'You already have a booking at this shop near that time' });
      }


      // Create appointment
      const { data: appointment, error } = await supabase
        .from('appointments')
        .insert({
          customer_id,
          shop_id,
          service_id,
          scheduled_datetime: scheduledDate.toISOString(),
          vehicle_type: vehicle_type?.trim() || null,
          plate_number: plate_number?.trim() || null,
          notes: notes?.trim() || null,
          status: 'booked',
        })
        .select(`
          appointment_id,
          status,
          scheduled_datetime,
          vehicle_type,
          plate_number,
          notes,
          created_at,
          shop_profiles ( shop_id, shop_name, shop_address, contact_number ),
          services ( service_id, service_name, price, estimated_duration_minutes )
        `)
        .single();

      if (error) throw error;

      res.status(201).json({ success: true, appointment });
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
          shop_profiles ( shop_id, shop_name, shop_address, contact_number, latitude, longitude ),
          services ( service_id, service_name, price, estimated_duration_minutes ),
          queue ( queue_id, queue_position, queue_status, joined_at )
        `)
        .eq('customer_id', customer_id)
        .order('scheduled_datetime', { ascending: false });

      if (filter === 'active') {
        query = query.in('status', ['booked', 'confirmed', 'in_progress']);
      } else if (filter === 'history') {
        query = query.in('status', ['completed', 'cancelled', 'no_show']);
      }

      const { data, error } = await query;
      if (error) throw error;

      // Separate active vs history for convenience
      const active = (data ?? []).filter(a => ['booked', 'confirmed', 'in_progress'].includes(a.status));
      const history = (data ?? []).filter(a => ['completed', 'cancelled', 'no_show'].includes(a.status));

      res.json({ appointments: data ?? [], active, history });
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
        .select('appointment_id, status')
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

      res.json({ success: true, message: 'Booking cancelled', appointment: data });
    } catch (error: any) {
      console.error('Cancel booking error:', error);
      res.status(500).json({ error: error.message || 'Failed to cancel booking' });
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
          customer_profile (
            customer_id,
            full_name,
            contact_number,
            profile_image_url,
            current_latitude,
            current_longitude,
            location_updated_at
          ),
          services ( service_id, service_name, price, estimated_duration_minutes )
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
      const confirmed = (data ?? []).filter(a => ['confirmed', 'in_progress'].includes(a.status));
      const history = (data ?? []).filter(a => ['completed', 'cancelled', 'no_show'].includes(a.status));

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
          total: (data ?? []).length,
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
// Owner updates booking status
// Body: { status: 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | 'no_show' }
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

      const validStatuses = ['confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'];
      if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({
          error: `status must be one of: ${validStatuses.join(', ')}`,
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

      // Enforce valid status transitions
      const transitions: Record<string, string[]> = {
        booked: ['confirmed', 'cancelled', 'no_show'],
        confirmed: ['in_progress', 'cancelled', 'no_show'],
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

      // ── Send Notification ──
      const customerUserId = (data.customer_profile as any)?.user_id;
      if (customerUserId) {
        const shopName = (data.shop_profiles as any)?.shop_name || 'The Car Wash';
        let title = '';
        let body = '';

        if (status === 'confirmed') {
          title = 'Booking Confirmed! ✅';
          body = `Your appointment at ${shopName} has been confirmed. See you there!`;
        } else if (status === 'cancelled') {
          title = 'Booking Cancelled ❌';
          body = `Your appointment at ${shopName} has been cancelled.`;
        } else if (status === 'no_show') {
          title = 'Missed Appointment ⚠️';
          body = `You were marked as no-show at ${shopName}.`;
        }

        if (title) {
          createNotification(customerUserId, title, body, 'appointment');
        }
      }

      res.json({ success: true, appointment: data });

    } catch (error: any) {
      console.error('Update booking status error:', error);
      res.status(500).json({ error: error.message || 'Failed to update booking status' });
    }
  }
);

export default router;
