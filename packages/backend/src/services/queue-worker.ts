import supabase from '../config/supabase';
import { createNotification } from '../routes/notifications';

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
    console.log('🚀 Queue Enforcement Worker started');
    this.intervalId = setInterval(() => this.checkLateAppointments(), this.CHECK_INTERVAL);
    
    // Run once immediately on start
    this.checkLateAppointments();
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
   * Scans for appointments that are more than 5 minutes late
   */
  private async checkLateAppointments() {
    if (this.isProcessing) {
      console.log('[QueueWorker] Previous run still active, skipping...');
      return;
    }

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

      // 4. Log the audit event
      await supabase.from('audit_logs').insert({
        user_id: user_id,
        event_type: 'appointment',
        action: 'auto_no_show',
        target_entity: 'appointments',
        target_id: appointment_id,
        details: { reason: 'Grace period expired', scheduled_at: appt.scheduled_datetime }
      });

      console.log(`[QueueWorker] Marked appointment ${appointment_id} as NO-SHOW.`);
    } catch (error) {
      console.error(`[QueueWorker] Failed to process no-show for ${appointment_id}:`, error);
    }
  }
}

export const queueWorker = new QueueWorker();
