import supabase from '../config/supabase';
import { createNotification } from '../routes/notifications';
import { AuditService } from './audit';

/**
 * QueueWorker Service
 * Responsible for enforcing automated queue rules.
 */
export class QueueWorker {
  private intervalId: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private readonly CHECK_INTERVAL = 60 * 1000; // Check every minute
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
   * Runs all automated checks every minute
   */
  private async runChecks() {
    await this.checkUpcomingAppointments(); // Auto-add to queue at scheduled time
    await this.checkLateAppointments();    // Auto-no-show if missed
  }

  /**
   * Auto-adds confirmed appointments to the queue when their scheduled time arrives.
   * Window: from 15 minutes before to 30 minutes after scheduled time.
   */
  private async checkUpcomingAppointments() {
    try {
      const now = new Date();
      const windowStart = new Date(now.getTime() - 15 * 60 * 1000).toISOString(); // 15 min before
      const windowEnd   = new Date(now.getTime() + 15 * 60 * 1000).toISOString(); // 15 min after

      // Find confirmed appointments within the time window
      const { data: due, error } = await supabase
        .from('appointments')
        .select('appointment_id, shop_id, customer_profile ( user_id )')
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
          .in('queue_status', ['waiting', 'called', 'in_service'])
          .maybeSingle();

        if (existing) continue; // Already queued

        // Get next position
        const { data: lastPos } = await supabase
          .from('queue')
          .select('queue_position')
          .eq('shop_id', appt.shop_id)
          .in('queue_status', ['waiting', 'called', 'in_service'])
          .order('queue_position', { ascending: false })
          .limit(1)
          .maybeSingle();

        const nextPosition = (lastPos?.queue_position ?? 0) + 1;

        await supabase.from('queue').insert({
          shop_id: appt.shop_id,
          appointment_id: appt.appointment_id,
          queue_position: nextPosition,
          entry_type: 'appointment',
          queue_status: 'waiting',
        });

        // Notify customer they are now in queue
        const userId = (appt.customer_profile as any)?.user_id;
        if (userId) {
          await createNotification(
            userId,
            'You are in the queue! 🚗',
            'Your appointment is starting soon! You have been automatically added to the service queue.',
            'queue'
          );
        }

        console.log(`[QueueWorker] ✅ Auto-queued appointment ${appt.appointment_id} at position ${nextPosition}`);
      }
    } catch (error) {
      console.error('[QueueWorker] Error auto-queuing appointments:', error);
    }
  }

  /**
   * Scans for appointments that are more than 30 minutes past their time with no queue entry
   */
  private async checkLateAppointments() {
    if (this.isProcessing) return;
    this.isProcessing = true;
    try {
      const now = new Date();
      const cutoffTime = new Date(now.getTime() - this.GRACE_PERIOD).toISOString();

      // 1. Find appointments that are 'booked' or 'confirmed' but late
      const { data: lateAppointments, error: fetchError } = await supabase
        .from('appointments')
        .select(`
          appointment_id,
          customer_id,
          shop_id,
          scheduled_datetime,
          customer_profile ( user_id )
        `)
        .in('status', ['booked', 'confirmed'])
        .lt('scheduled_datetime', cutoffTime);

      if (fetchError) throw fetchError;

      if (!lateAppointments || lateAppointments.length === 0) return;

      console.log(`[QueueWorker] Found ${lateAppointments.length} late appointments. Processing...`);

      for (const appt of lateAppointments) {
        await this.handleNoShow(appt);
      }
    } catch (error) {
      console.error('[QueueWorker] Error checking late appointments:', error);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Marks an appointment as No-Show and removes it from the live queue
   */
  private async handleNoShow(appt: any) {
    const { appointment_id, customer_id, shop_id, customer_profile } = appt;
    const user_id = (customer_profile as any)?.user_id;

    try {
      // 1. Update appointment status
      const { error: updateError } = await supabase
        .from('appointments')
        .update({ status: 'no_show', updated_at: new Date().toISOString() })
        .eq('appointment_id', appointment_id);

      if (updateError) throw updateError;

      // 2. Remove from live queue if present
      const { error: queueError } = await supabase
        .from('queue')
        .delete()
        .eq('appointment_id', appointment_id);

      if (queueError) throw queueError;

      // 3. Notify the customer
      if (user_id) {
        await createNotification(
          user_id,
          'Appointment Cancelled',
          'Your appointment was cancelled as you were not marked on-site within 5 minutes of your scheduled time.',
          'appointment'
        );
      }

      // 4. Log the audit event (visible in admin System Logs)
      await AuditService.log({
        action_type: 'BOOKING_NO_SHOW',
        actor_id: user_id || 'queue-worker',
        actor_role: 'system',
        target_id: appointment_id,
        target_type: 'appointments',
        details: {
          reason: 'Grace period expired (5 min)',
          scheduled_at: appt.scheduled_datetime,
          shop_id,
          customer_id,
        },
        severity: 'warning',
      });

      console.log(`[QueueWorker] Marked appointment ${appointment_id} as NO-SHOW.`);
    } catch (error) {
      console.error(`[QueueWorker] Failed to process no-show for ${appointment_id}:`, error);
    }
  }
}

export const queueWorker = new QueueWorker();
