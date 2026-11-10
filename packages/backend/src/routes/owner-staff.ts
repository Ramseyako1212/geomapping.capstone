import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { normalizePhilippinePhone } from '../utils/phone';
import { AuditService } from '../services/audit';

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

import { parseStaffIdsFromRow, resolveQueueTiming } from './owner-queue';

/** Enrich employees with real-time availability status, ongoing service countdowns, and vehicle info. */
async function enrichEmployeesWithLiveStatus(shop_id: string, employees: any[]): Promise<void> {
  if (!employees || employees.length === 0) return;

  // 1. Fetch active queue entries in this shop
  const { data: queueData, error } = await supabase
    .from('queue')
    .select(`
      queue_id,
      queue_status,
      entry_type,
      employee_id,
      assigned_staff_ids,
      joined_at,
      appointments (
        appointment_id,
        scheduled_datetime,
        status,
        plate_number,
        vehicle_type,
        vehicle_model,
        vehicle_color,
        notes,
        updated_at,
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
        services ( service_name, price, estimated_duration_minutes )
      )
    `)
    .eq('shop_id', shop_id)
    .in('queue_status', ['waiting', 'called', 'in_service', 'drying']);

  if (error) {
    console.warn('enrichEmployeesWithLiveStatus error:', error.message);
  }

  const activeQueue: any[] = (queueData as any[]) || [];
  for (const q of activeQueue) {
    resolveQueueTiming(q);
  }

  // 2. Map each employee
  for (const emp of employees) {
    if (!emp.is_active) {
      emp.availability_status = 'unavailable';
      emp.is_available = false;
      emp.active_assignment = null;
      emp.upcoming_assignment = null;
      continue;
    }

    // Check ongoing service (in_service or drying)
    const ongoingEntry: any = activeQueue.find((q) => {
      if (!['in_service', 'drying'].includes(q.queue_status)) return false;
      const staffIds = [
        ...parseStaffIdsFromRow(q),
        ...(q.employee_id ? [String(q.employee_id)] : []),
      ];
      return staffIds.includes(emp.employee_id) || emp.assigned_task === q.queue_id;
    });

    if (ongoingEntry) {
      const isOverdue = ongoingEntry.is_overdue === true;
      emp.availability_status = isOverdue ? 'overdue' : 'busy';
      emp.is_available = false;
      const plate =
        (ongoingEntry.appointments as any)?.plate_number ||
        (ongoingEntry.walk_ins as any)?.plate_number ||
        'N/A';
      const model =
        (ongoingEntry.appointments as any)?.vehicle_model ||
        (ongoingEntry.appointments as any)?.vehicle_type ||
        (ongoingEntry.walk_ins as any)?.vehicle_type ||
        'Vehicle';
      const custName =
        (ongoingEntry.appointments as any)?.customer_profile?.full_name ||
        (ongoingEntry.walk_ins as any)?.customer_name ||
        'Customer';
      const svcName =
        (ongoingEntry.appointments as any)?.services?.service_name ||
        (ongoingEntry.walk_ins as any)?.services?.service_name ||
        'Car wash';

      emp.active_assignment = {
        queue_id: ongoingEntry.queue_id,
        queue_status: ongoingEntry.queue_status,
        customer_name: custName,
        customer_type: ongoingEntry.entry_type === 'walkin' ? 'Walk-in' : 'Booking',
        vehicle_plate: plate,
        vehicle_model: model,
        service_name: svcName,
        service_started_at: ongoingEntry.service_started_at,
        estimated_duration_minutes: ongoingEntry.estimated_duration_minutes,
        estimated_completion_at: ongoingEntry.estimated_completion_at,
        elapsed_seconds: ongoingEntry.elapsed_seconds,
        remaining_seconds: ongoingEntry.remaining_seconds,
        is_overdue: isOverdue,
        overdue_seconds: ongoingEntry.overdue_seconds || 0,
      };
      emp.upcoming_assignment = null;
      continue;
    }

    // Check manual status in assigned_task (e.g. 'On Break', 'Off Duty')
    const taskLower = (emp.assigned_task || '').trim().toLowerCase();
    if (taskLower === 'on break' || taskLower === 'break' || taskLower === 'lunch') {
      emp.availability_status = 'on_break';
      emp.is_available = false;
      emp.active_assignment = null;
      emp.upcoming_assignment = null;
      continue;
    }
    if (taskLower === 'off duty' || taskLower === 'off_duty' || taskLower === 'day off') {
      emp.availability_status = 'off_duty';
      emp.is_available = false;
      emp.active_assignment = null;
      emp.upcoming_assignment = null;
      continue;
    }

    // Check upcoming entry (called or waiting)
    const upcomingEntry: any = activeQueue.find((q) => {
      if (!['called', 'waiting'].includes(q.queue_status)) return false;
      const staffIds = [
        ...parseStaffIdsFromRow(q),
        ...(q.employee_id ? [String(q.employee_id)] : []),
      ];
      return staffIds.includes(emp.employee_id);
    });

    if (upcomingEntry) {
      emp.availability_status = 'assigned';
      emp.is_available = true; // Still available before service starts, but has pending vehicle
      const plate =
        (upcomingEntry.appointments as any)?.plate_number ||
        (upcomingEntry.walk_ins as any)?.plate_number ||
        'N/A';
      const model =
        (upcomingEntry.appointments as any)?.vehicle_model ||
        (upcomingEntry.appointments as any)?.vehicle_type ||
        (upcomingEntry.walk_ins as any)?.vehicle_type ||
        'Vehicle';
      const custName =
        (upcomingEntry.appointments as any)?.customer_profile?.full_name ||
        (upcomingEntry.walk_ins as any)?.customer_name ||
        'Customer';
      const svcName =
        (upcomingEntry.appointments as any)?.services?.service_name ||
        (upcomingEntry.walk_ins as any)?.services?.service_name ||
        'Car wash';

      emp.upcoming_assignment = {
        queue_id: upcomingEntry.queue_id,
        queue_status: upcomingEntry.queue_status,
        customer_name: custName,
        customer_type: upcomingEntry.entry_type === 'walkin' ? 'Walk-in' : 'Booking',
        vehicle_plate: plate,
        vehicle_model: model,
        service_name: svcName,
      };
      emp.active_assignment = null;
      continue;
    }

    // Default: fully available
    emp.availability_status = 'available';
    emp.is_available = true;
    emp.active_assignment = null;
    emp.upcoming_assignment = null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/owner/staff  — list all employees for the owner's shop
// ═══════════════════════════════════════════════════════════════════════════
router.get(
  '/',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const activeOnly = req.query.active_only === 'true';

      let query = supabase
        .from('employees')
        .select('*')
        .eq('shop_id', shop_id)
        .order('date_hired', { ascending: true });

      if (activeOnly) {
        query = query.eq('is_active', true);
      }

      const { data, error } = await query;
      if (error) throw error;

      if (Array.isArray(data)) {
        await enrichEmployeesWithLiveStatus(shop_id, data);
      }

      res.json({ shop_id, employees: data });
    } catch (error: any) {
      console.error('Get staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch staff' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/owner/staff/:employee_id  — get a single employee
// ═══════════════════════════════════════════════════════════════════════════
router.get(
  '/:employee_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { employee_id } = req.params;

      const { data, error } = await supabase
        .from('employees')
        .select('*')
        .eq('employee_id', employee_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Employee not found' });

      await enrichEmployeesWithLiveStatus(shop_id, [data]);

      // Get their service record count
      const { count: totalServices } = await supabase
        .from('service_records')
        .select('service_record_id', { count: 'exact', head: true })
        .eq('employee_id', employee_id)
        .eq('shop_id', shop_id);

      res.json({ employee: data, total_services: totalServices ?? 0 });
    } catch (error: any) {
      console.error('Get single staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch employee' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/owner/staff  — add a new employee
// ═══════════════════════════════════════════════════════════════════════════
router.post(
  '/',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { full_name, contact_number, position, date_hired, assigned_task } = req.body;

      if (!full_name) {
        return res.status(400).json({ error: 'full_name is required' });
      }

      const cleanName = String(full_name).trim();
      if (!cleanName) {
        return res.status(400).json({ error: 'full_name is required' });
      }

      // employees.contact_number CHECK is ^\+639\d{9}$ — anything else must be NULL
      // or the insert fails. Same behavior as walk-ins.
      const rawContact = contact_number ? String(contact_number).trim() : '';
      const cleanContact = normalizePhilippinePhone(rawContact);

      // ── Duplicate guard ───────────────────────────────────────────────────
      // Block adding two employees with the same name (case-insensitive) in
      // the same shop. If the contact number is provided, also block that.
      const { data: existingByName } = await supabase
        .from('employees')
        .select('employee_id, full_name, is_active')
        .eq('shop_id', shop_id)
        .ilike('full_name', cleanName)
        .maybeSingle();

      if (existingByName) {
        return res.status(409).json({
          error: existingByName.is_active
            ? `An employee named "${existingByName.full_name}" already exists.`
            : `An inactive employee named "${existingByName.full_name}" already exists. Reactivate them instead.`,
          duplicate: true,
          existing_employee_id: existingByName.employee_id,
          existing_is_active: existingByName.is_active,
        });
      }

      if (cleanContact) {
        const { data: existingByContact } = await supabase
          .from('employees')
          .select('employee_id, full_name, is_active')
          .eq('shop_id', shop_id)
          .eq('contact_number', cleanContact)
          .maybeSingle();

        if (existingByContact) {
          return res.status(409).json({
            error: `Contact number is already used by "${existingByContact.full_name}".`,
            duplicate: true,
            existing_employee_id: existingByContact.employee_id,
            existing_is_active: existingByContact.is_active,
          });
        }
      }

      const { data, error } = await supabase
        .from('employees')
        .insert({
          shop_id,
          full_name: cleanName,
          contact_number: cleanContact,
          position: position?.trim() || null,
          date_hired: date_hired || new Date().toISOString().split('T')[0],
          assigned_task: assigned_task?.trim() || null,
          productivity_score: 0.0,
          is_active: true,
        })
        .select()
        .single();

      if (error) throw error;

      void AuditService.logActivity(req.user!.user_id, 'owner', 'STAFF_ADDED', {
        targetId: data.employee_id,
        targetType: 'employees',
        details: { shop_id, full_name: data.full_name, position: data.position ?? null },
      });

      res.status(201).json({ success: true, employee: data });
    } catch (error: any) {
      console.error('Create staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to create employee' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// PUT /api/owner/staff/:employee_id  — update employee details
// ═══════════════════════════════════════════════════════════════════════════
router.put(
  '/:employee_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { employee_id } = req.params;
      const { full_name, contact_number, position, assigned_task, is_active, productivity_score } = req.body;

      // Verify ownership
      const { data: existing, error: fetchErr } = await supabase
        .from('employees')
        .select('employee_id')
        .eq('employee_id', employee_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) return res.status(404).json({ error: 'Employee not found' });

      const updates: any = {};
      if (full_name !== undefined) updates.full_name = String(full_name).trim();
      if (contact_number !== undefined) {
        const raw = contact_number ? String(contact_number).trim() : '';
        updates.contact_number = raw ? normalizePhilippinePhone(raw) : null;
      }
      if (position !== undefined) updates.position = position?.trim() || null;
      if (assigned_task !== undefined) updates.assigned_task = assigned_task?.trim() || null;
      if (is_active !== undefined) updates.is_active = Boolean(is_active);
      if (productivity_score !== undefined) updates.productivity_score = Number(productivity_score);

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      // ── Rename duplicate guard ────────────────────────────────────────────
      if (updates.full_name) {
        const { data: clash } = await supabase
          .from('employees')
          .select('employee_id, full_name')
          .eq('shop_id', shop_id)
          .ilike('full_name', updates.full_name)
          .neq('employee_id', employee_id)
          .maybeSingle();

        if (clash) {
          return res.status(409).json({
            error: `Another employee named "${clash.full_name}" already exists in this shop.`,
            duplicate: true,
          });
        }
      }

      if (updates.contact_number) {
        const { data: clash } = await supabase
          .from('employees')
          .select('employee_id, full_name')
          .eq('shop_id', shop_id)
          .eq('contact_number', updates.contact_number)
          .neq('employee_id', employee_id)
          .maybeSingle();

        if (clash) {
          return res.status(409).json({
            error: `Contact number is already used by "${clash.full_name}".`,
            duplicate: true,
          });
        }
      }

      const { data, error } = await supabase
        .from('employees')
        .update(updates)
        .eq('employee_id', employee_id)
        .select()
        .single();

      if (error) throw error;

      void AuditService.logActivity(req.user!.user_id, 'owner', 'STAFF_UPDATED', {
        targetId: employee_id as string,
        targetType: 'employees',
        details: { shop_id, changed_fields: Object.keys(updates), full_name: data.full_name },
      });

      res.json({ success: true, employee: data });
    } catch (error: any) {
      console.error('Update staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to update employee' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// PATCH /api/owner/staff/:employee_id/deactivate  — soft-delete (deactivate)
// ═══════════════════════════════════════════════════════════════════════════
router.patch(
  '/:employee_id/deactivate',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { employee_id } = req.params;

      const { data, error } = await supabase
        .from('employees')
        .update({ is_active: false })
        .eq('employee_id', employee_id)
        .eq('shop_id', shop_id)
        .select()
        .single();

      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Employee not found' });

      void AuditService.logActivity(req.user!.user_id, 'owner', 'STAFF_DEACTIVATED', {
        targetId: employee_id as string,
        targetType: 'employees',
        details: { shop_id, full_name: data.full_name },
        severity: 'warning',
      });

      res.json({ success: true, employee: data });
    } catch (error: any) {
      console.error('Deactivate staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to deactivate employee' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// PATCH /api/owner/staff/:employee_id/status — toggle staff status (available/on_break/off_duty)
// ═══════════════════════════════════════════════════════════════════════════
router.patch(
  '/:employee_id/status',
  authMiddleware,
  roleMiddleware(['owner', 'admin']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { employee_id } = req.params;
      const { status } = req.body;

      const { data: existing, error: fetchErr } = await supabase
        .from('employees')
        .select('*')
        .eq('employee_id', employee_id)
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) return res.status(404).json({ error: 'Employee not found' });

      const updates: any = {};
      const normStatus = String(status || '').toLowerCase().trim();
      if (normStatus === 'on_break' || normStatus === 'break') {
        updates.assigned_task = 'On Break';
        updates.is_active = true;
      } else if (normStatus === 'off_duty') {
        updates.assigned_task = 'Off Duty';
        updates.is_active = true;
      } else if (normStatus === 'available') {
        updates.assigned_task = null;
        updates.is_active = true;
      } else if (normStatus === 'unavailable' || normStatus === 'inactive') {
        updates.is_active = false;
      } else {
        return res.status(400).json({ error: 'Invalid status. Use available, on_break, or off_duty' });
      }

      const { data: updated, error: updateErr } = await supabase
        .from('employees')
        .update(updates)
        .eq('employee_id', employee_id)
        .select()
        .single();

      if (updateErr) throw updateErr;

      await enrichEmployeesWithLiveStatus(shop_id, [updated]);

      void AuditService.logActivity(req.user!.user_id, 'owner', 'STAFF_STATUS_UPDATED', {
        targetId: employee_id as string,
        targetType: 'employees',
        details: { shop_id, full_name: updated.full_name, status: normStatus },
      });

      res.json({ success: true, employee: updated });
    } catch (error: any) {
      console.error('Update staff status error:', error);
      res.status(500).json({ error: error.message || 'Failed to update employee status' });
    }
  }
);

// PATCH /api/owner/staff/:employee_id/activate  — reactivate employee
// ═══════════════════════════════════════════════════════════════════════════
router.patch(
  '/:employee_id/activate',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { employee_id } = req.params;

      const { data, error } = await supabase
        .from('employees')
        .update({ is_active: true })
        .eq('employee_id', employee_id)
        .eq('shop_id', shop_id)
        .select()
        .single();

      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Employee not found' });

      void AuditService.logActivity(req.user!.user_id, 'owner', 'STAFF_ACTIVATED', {
        targetId: employee_id as string,
        targetType: 'employees',
        details: { shop_id, full_name: data.full_name },
      });

      res.json({ success: true, employee: data });
    } catch (error: any) {
      console.error('Activate staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to activate employee' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// DELETE /api/owner/staff/:employee_id  — hard-delete an employee
// ═══════════════════════════════════════════════════════════════════════════
router.delete(
  '/:employee_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { employee_id } = req.params;

      // Check for existing service records to prevent orphaning
      const { count: recordCount } = await supabase
        .from('service_records')
        .select('service_record_id', { count: 'exact', head: true })
        .eq('employee_id', employee_id);

      if (recordCount && recordCount > 0) {
        return res.status(409).json({
          error: 'Cannot delete employee with existing service records. Deactivate instead.',
          suggestion: 'Use PATCH /:employee_id/deactivate',
        });
      }

      const { error } = await supabase
        .from('employees')
        .delete()
        .eq('employee_id', employee_id)
        .eq('shop_id', shop_id);

      if (error) throw error;

      void AuditService.logActivity(req.user!.user_id, 'owner', 'STAFF_DELETED', {
        targetId: employee_id as string,
        targetType: 'employees',
        details: { shop_id },
        severity: 'warning',
      });

      res.json({ success: true, message: 'Employee deleted' });
    } catch (error: any) {
      console.error('Delete staff error:', error);
      res.status(500).json({ error: error.message || 'Failed to delete employee' });
    }
  }
);

/**
 * Re-calculates and updates the productivity_score for an employee
 * Based on:
 * 1. Efficiency: (Sum of Estimated Minutes) / (Sum of Actual Minutes)
 * 2. Volume: Total services completed
 */
export async function updateEmployeeProductivity(employee_id: string): Promise<void> {
  try {
    // 1. Fetch all completed service records for this employee
    const { data: records, error } = await supabase
      .from('service_records')
      .select(`
        service_start_time,
        service_end_time,
        services ( estimated_duration_minutes )
      `)
      .eq('employee_id', employee_id)
      .eq('final_status', 'completed');

    if (error) throw error;
    if (!records || records.length === 0) return;

    let totalEstimatedMinutes = 0;
    let totalActualMinutes = 0;

    for (const record of records) {
      const estimated = (record.services as any)?.estimated_duration_minutes || 30;
      const start = new Date(record.service_start_time);
      const end = new Date(record.service_end_time);
      const actual = Math.max(1, (end.getTime() - start.getTime()) / 60000); // min 1 minute

      totalEstimatedMinutes += estimated;
      totalActualMinutes += actual;
    }

    // Efficiency Factor (0.0 to 2.0)
    const efficiency = Math.min(2.0, totalEstimatedMinutes / totalActualMinutes);
    
    // Volume Factor (Logarithmic growth)
    const volume = Math.log10(records.length + 1);

    // Productivity Score (0.00 to 9.99)
    // Formula: (Efficiency * 4) + (Volume * 2)
    const score = Math.min(9.99, (efficiency * 4) + (volume * 2));

    await supabase
      .from('employees')
      .update({ productivity_score: Number(score.toFixed(2)) })
      .eq('employee_id', employee_id);

    console.log(`📈 Updated productivity for employee ${employee_id}: ${score.toFixed(2)}`);
  } catch (error) {
    console.error('Update productivity error:', error);
  }
}

export default router;

