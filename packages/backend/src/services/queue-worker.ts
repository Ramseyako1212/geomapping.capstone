import supabase from '../config/supabase';
import { createNotification } from '../routes/notifications';
import { AuditService } from './audit';
import { refundGlobalPoints } from '../utils/global-rewards';
import { setNoteTag } from '../utils/lateness-policy';

/**
 * QueueWorker Service
 * Responsible for enforcing automated queue rules, 10-minute reminders,
 * and 5-minute lateness policy auto-voiding.
 */
export class QueueWorker {
  private intervalId: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private isProcessingReminders = false;
  private readonly CHECK_INTERVAL = 15 * 1000; // Check every 15s so voiding is near the 5:00 mark
  private readonly GRACE_PERIOD = 5 * 60 * 1000; // 5 minutes grace period

  /**
   * Start the background worker
   */
  start() {
    console.log('🚀 Queue Automation Worker started');
    this.intervalId = setInterval(() => this.runChecks(), this.CHECK_INTERVAL);
    // Run once immediately on start
    this.runChecks();
  }

  /**
   * Stop the background worker
   */
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('🛑 Queue Enforcement Worker stopped');
    }
  }

  /**
   * Runs all automated checks
   */
  private async runChecks() {
    await this.checkUpcomingAppointments(); // Auto-add to queue at scheduled time
    await this.checkTenMinuteReminders();   // 10-minute automated reminder
    await this.checkLateAppointments();     // Auto-void if past grace period
  }

  /**
   * Auto-adds confirmed appointments to the queue when their scheduled time arrives.
   * Window: from 15 minutes before to 15 minutes after scheduled time.
   */
  private async checkUpcomingAppointments() {
    try {
      const now = new Date();
      const windowStart = new Date(now.getTime() - 15 * 60 * 1000).toISOString(); // 15 min before
      const windowEnd   = new Date(now.getTime() + 15 * 60 * 1000).toISOString(); // 15 min after

      // Find confirmed appointments within the time window
      const { data: due, error } = await supabase
        .from('appointments')
        .select('appointment_id, shop_id, scheduled_datetime, customer_profile ( user_id )')
        .eq('status', 'confirmed')
        .gte('scheduled_datetime', windowStart)
        .lte('scheduled_datetime', windowEnd);

      if (error) throw error;
      if (!due || due.length === 0) return;

      for (const appt of due) {
        // Skip if already in queue
        const { data: existing } = await supabase
          .from('queue')
          .select('queue_id')
          .eq('appointment_id', appt.appointment_id)
          .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
          .maybeSingle();

        if (existing) continue; // Already queued

        // Get next position
        const { data: lastPos } = await supabase
          .from('queue')
          .select('queue_position')
          .eq('shop_id', appt.shop_id)
          .in('queue_status', ['waiting', 'called', 'in_service', 'drying'])
          .order('queue_position', { ascending: false })
          .limit(1)
          .maybeSingle();

        const nextPosition = (lastPos?.queue_position ?? 0) + 1;
        // Grace ends 5 minutes after scheduled time
        const scheduledIso = (appt as any).scheduled_datetime as string | undefined;
        const graceBase = scheduledIso ? new Date(scheduledIso).getTime() : Date.now();
        const graceEnd = new Date(
          (Number.isFinite(graceBase) ? graceBase : Date.now()) + this.GRACE_PERIOD
        ).toISOString();

        await supabase.from('queue').insert({
          shop_id: appt.shop_id,
          appointment_id: appt.appointment_id,
          queue_position: nextPosition,
          entry_type: 'appointment',
          queue_status: 'waiting',
          grace_period_ends_at: graceEnd,
        });

        // Notify customer they are now in queue
        const userId = (appt.customer_profile as any)?.user_id;
        if (userId) {
          await createNotification(
            userId,
            'Added to queue',
            "Your appointment is starting soon. You've been added to the service queue. Please arrive within 5 minutes.",
            'queue',
            'customer'
          );
        }

        console.log(`[QueueWorker] ✅ Auto-queued appointment ${appt.appointment_id} at position ${nextPosition}`);
      }
    } catch (error) {
      console.error('[QueueWorker] Error auto-queuing appointments:', error);
    }
  }

  /**
   * Automated reminder sent 10 minutes before the scheduled appointment.
   * Includes: shop name, scheduled time, vehicle, lateness policy reminder, and arrival buttons hint.
   */
  private async checkTenMinuteReminders() {
    if (this.isProcessingReminders) return;
    this.isProcessingReminders = true;
    try {
      const now = new Date();
      // Look for appointments scheduled within [now, now + 10.5 minutes]
      const windowStart = new Date(now.getTime() - 60 * 1000).toISOString();
      const windowEnd = new Date(now.getTime() + 10.5 * 60 * 1000).toISOString();

      const { data: upcoming, error } = await supabase
        .from('appointments')
        .select(`
          appointment_id,
          shop_id,
          scheduled_datetime,
          plate_number,
          vehicle_model,
          vehicle_type,
          notes,
          status,
          customer_profile ( user_id ),
          shop_profiles ( shop_name, shop_address, contact_number ),
          services ( service_name )
        `)
        .in('status', ['booked', 'confirmed'])
        .gte('scheduled_datetime', windowStart)
        .lte('scheduled_datetime', windowEnd);

      if (error) throw error;
      if (!upcoming || upcoming.length === 0) return;

      for (const appt of upcoming) {
        const notesStr = String(appt.notes || '');
        // Skip if 10-minute reminder has already been sent
        if (/\[Reminder10mSent:/i.test(notesStr)) continue;

        const userId = (appt.customer_profile as any)?.user_id;
        if (!userId) continue;

        const shop = appt.shop_profiles as any;
        const shopName = shop?.shop_name || 'Car Wash';
        const carInfo = `${appt.plate_number || ''} ${appt.vehicle_model || appt.vehicle_type || ''}`.trim();
        const scheduledTime = new Date(appt.scheduled_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        const reminderBody =
          `Your appointment at ${shopName} for ${carInfo} is scheduled in 10 minutes (${scheduledTime}).\n` +
          `• Lateness Policy: Customers arriving more than 5 minutes late will have their appointment automatically voided.\n` +
          `• Please update your arrival status in the app: 'On the Way', 'Already Arrived', or 'Running Late'.`;

        await createNotification(
          userId,
          'Appointment Reminder (in 10 minutes)',
          reminderBody,
          'appointment',
          'customer'
        );

        // Record reminder sent tag in appointment notes
        const nowIso = new Date().toISOString();
        const updatedNotes = setNoteTag(notesStr, /\[Reminder10mSent:\s*[^\]]+\]/i, `[Reminder10mSent: ${nowIso}]`);
        await supabase
          .from('appointments')
          .update({ notes: updatedNotes, updated_at: nowIso })
          .eq('appointment_id', appt.appointment_id);

        console.log(`[QueueWorker] 🔔 10-minute reminder sent for appointment ${appt.appointment_id}`);
      }
    } catch (error) {
      console.error('[QueueWorker] Error checking 10-minute reminders:', error);
    } finally {
      this.isProcessingReminders = false;
    }
  }

  /**
   * Scans for appointments more than 5 minutes past scheduled time without arrival.
   * If customer did not arrive and no active exception was approved, marks as Voided.
   */
  private async checkLateAppointments() {
    if (this.isProcessing) return;
    this.isProcessing = true;
    try {
      const now = new Date();
      const cutoffTime = new Date(now.getTime() - this.GRACE_PERIOD).toISOString();

      // Find appointments that are 'booked' or 'confirmed' and past the 5-minute mark
      const { data: lateAppointments, error: fetchError } = await supabase
        .from('appointments')
        .select(`
          appointment_id,
          customer_id,
          shop_id,
          scheduled_datetime,
          payment_method,
          points_spent,
          notes,
          plate_number,
          vehicle_model,
          vehicle_type,
          customer_profile ( user_id ),
          shop_profiles ( shop_name )
        `)
        .in('status', ['booked', 'confirmed'])
        .lt('scheduled_datetime', cutoffTime);

      if (fetchError) throw fetchError;
      if (!lateAppointments || lateAppointments.length === 0) return;

      console.log(`[QueueWorker] Found ${lateAppointments.length} late appointments. Evaluating grace period...`);

      for (const appt of lateAppointments) {
        await this.handleGracePeriodExpiration(appt);
      }
    } catch (error) {
      console.error('[QueueWorker] Error checking late appointments:', error);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Checks whether an appointment should be voided for exceeding the 5-minute grace period.
   * If the customer arrived or an approved exception is active, auto-void is prevented.
   */
  private async handleGracePeriodExpiration(appt: any) {
    const { appointment_id, customer_id, shop_id, customer_profile, notes } = appt;
    const user_id = (customer_profile as any)?.user_id;
    const notesStr = String(notes || '');

    try {
      // 1. Skip if customer already arrived or in service
      if (/\[ArrivalStatus:\s*arrived\]/i.test(notesStr) || /\[ArrivedAt:/i.test(notesStr)) {
        return;
      }

      const { data: activeQueue } = await supabase
        .from('queue')
        .select('queue_id, queue_status')
        .eq('appointment_id', appointment_id)
        .in('queue_status', ['called', 'in_service', 'drying', 'served'])
        .limit(1)
        .maybeSingle();

      if (activeQueue) {
        return;
      }

      // 2. Check if an approved exception exists and is still valid
      const exceptionMatch = notesStr.match(/\[GraceException:\s*(\{.*?\})\]/);
      if (exceptionMatch) {
        try {
          const parsedEx = JSON.parse(exceptionMatch[1]);
          if (parsedEx.approved === true && parsedEx.extended_grace_ends_at) {
            const extendedUntil = new Date(parsedEx.extended_grace_ends_at).getTime();
            if (Date.now() < extendedUntil) {
              console.log(`[QueueWorker] Skipping void for ${appointment_id} — approved exception active until ${parsedEx.extended_grace_ends_at}`);
              return;
            }
          }
        } catch (_) {}
      }

      // Check if customer submitted a late notice with an estimated arrival
      const lateReportMatch = notesStr.match(/\[LateReport:\s*(\{.*?\})\]/);
      if (lateReportMatch) {
        try {
          const parsedLate = JSON.parse(lateReportMatch[1]);
          if (parsedLate.estimated_arrival) {
            const lateEstTime = new Date(parsedLate.estimated_arrival).getTime();
            // Honor customer's reported arrival time plus 5-minute buffer before auto-voiding
            if (Date.now() < lateEstTime + this.GRACE_PERIOD) {
              console.log(`[QueueWorker] Skipping void for ${appointment_id} — customer reported late with ETA ${parsedLate.estimated_arrival}`);
              return;
            }
          }
        } catch (_) {}
      }

      // 3. Grace period has expired! Automatically mark appointment as VOIDED.
      console.log(`[QueueWorker] ⚠️ Auto-voiding appointment ${appointment_id} — exceeded 5-minute grace period.`);

      // Refund points if customer paid with points
      if (appt.payment_method === 'points' && (appt.points_spent ?? 0) > 0 && shop_id) {
        try {
          await refundGlobalPoints({
            customer_id,
            shop_id,
            amount: appt.points_spent,
            notes: `Refund for voided appointment ${appointment_id}`,
          });
          console.log(`[QueueWorker] 💰 Refunded ${appt.points_spent} points for voided appointment ${appointment_id}`);
        } catch (refundErr) {
          console.error(`[QueueWorker] Failed to refund points for voided ${appointment_id}:`, refundErr);
        }
      }

      const nowIso = new Date().toISOString();
      const voidPayload = {
        voided_at: nowIso,
        reason: 'exceeded_5min_grace_period',
      };
      let updatedNotes = setNoteTag(notesStr, /\[Voided:\s*\{.*?\}\]/, `[Voided: ${JSON.stringify(voidPayload)}]`);
      updatedNotes = setNoteTag(updatedNotes, /\[ArrivalStatus:\s*[^\]]+\]/i, '[ArrivalStatus: voided]');

      // Update appointment status to 'voided'
      const { error: updateError } = await supabase
        .from('appointments')
        .update({ status: 'voided', notes: updatedNotes, updated_at: nowIso })
        .eq('appointment_id', appointment_id);

      if (updateError) throw updateError;

      // Abandon queue entry and release queue capacity
      await supabase
        .from('queue')
        .update({
          queue_status: 'abandoned',
          left_queue_at: nowIso,
          grace_period_ends_at: null,
        })
        .eq('appointment_id', appointment_id)
        .eq('queue_status', 'waiting');

      // Notify customer that appointment was automatically voided
      if (user_id) {
        const shopName = (appt.shop_profiles as any)?.shop_name || 'Car Wash';
        await createNotification(
          user_id,
          'Appointment Voided',
          `Your appointment at ${shopName} was automatically voided because you did not arrive within the 5-minute grace period. You may book another available time slot.`,
          'appointment',
          'customer'
        );
      }

      // Log the audit event
      await AuditService.log({
        action_type: 'BOOKING_VOIDED',
        actor_id: user_id || 'queue-worker',
        actor_role: 'system',
        target_id: appointment_id,
        target_type: 'appointments',
        details: {
          reason: 'exceeded_5min_grace_period',
          scheduled_at: appt.scheduled_datetime,
          shop_id,
          customer_id,
          voided_at: nowIso,
        },
        severity: 'warning',
      });

      console.log(`[QueueWorker] ✅ Successfully marked appointment ${appointment_id} as VOIDED.`);
    } catch (error) {
      console.error(`[QueueWorker] Failed to void appointment ${appointment_id}:`, error);
    }
  }
}

export const queueWorker = new QueueWorker();
