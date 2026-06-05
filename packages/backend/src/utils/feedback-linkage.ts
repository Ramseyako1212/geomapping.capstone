import supabase from '../config/supabase';

export const FEEDBACK_APPOINTMENT_ID_SETUP_HINT =
  'Run packages/backend/sql/add_feedbacks_appointment_id.sql in the Supabase SQL editor, then retry.';

/** PostgREST errors when appointment_id column is missing or schema cache is stale. */
export function isAppointmentIdColumnMissing(error: unknown): boolean {
  const msg = ((error as { message?: string })?.message ?? '').toLowerCase();
  return (
    msg.includes('appointment_id does not exist') ||
    (msg.includes('appointment_id') && msg.includes('schema cache'))
  );
}

/** True when this appointment already has a linked review. */
export async function appointmentHasFeedback(
  appointmentId: string,
  serviceRecordId?: string | null,
): Promise<boolean> {
  const { data: byAppt, error: apptErr } = await supabase
    .from('feedbacks')
    .select('feedback_id')
    .eq('appointment_id', appointmentId)
    .maybeSingle();

  if (!isAppointmentIdColumnMissing(apptErr) && byAppt) {
    return true;
  }

  if (serviceRecordId && !serviceRecordId.startsWith('pending_')) {
    const { data: bySvc } = await supabase
      .from('feedbacks')
      .select('feedback_id')
      .eq('service_record_id', serviceRecordId)
      .maybeSingle();
    if (bySvc) return true;
  }

  return false;
}

/**
 * Match legacy feedback rows (no appointment_id / service_record_id) to completed
 * appointments by shop + submission time near completion. Each feedback is used once.
 */
export async function buildLegacyFeedbackClaims(
  appointments: Array<{
    appointment_id: string;
    status: string;
    created_at: string;
    updated_at: string;
    shop_id?: string;
    shop_profiles?: { shop_id?: string } | { shop_id?: string }[] | null;
  }>,
  customerId: string,
): Promise<Map<string, boolean>> {
  const claims = new Map<string, boolean>();
  const completed = appointments.filter((a) =>
    ['completed', 'done'].includes(a.status),
  );
  if (completed.length === 0) return claims;

  const { data: orphaned } = await supabase
    .from('feedbacks')
    .select('feedback_id, shop_id, submitted_at')
    .eq('customer_id', customerId)
    .is('service_record_id', null)
    .order('submitted_at', { ascending: true });

  const pool = orphaned ?? [];
  const used = new Set<string>();

  const sortedAppts = [...completed].sort(
    (a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime(),
  );

  for (const appt of sortedAppts) {
    const shopId =
      (Array.isArray(appt.shop_profiles)
        ? appt.shop_profiles[0]?.shop_id
        : (appt.shop_profiles as { shop_id?: string } | null)?.shop_id) ||
      appt.shop_id;
    if (!shopId) {
      claims.set(appt.appointment_id, false);
      continue;
    }

    const createdAt = new Date(appt.created_at).getTime();
    const doneAt = new Date(appt.updated_at).getTime();
    const windowEnd = doneAt + 2 * 60 * 60 * 1000;

    const candidates = pool.filter((f) => {
      if (used.has(f.feedback_id) || f.shop_id !== shopId) return false;
      const submitted = new Date(f.submitted_at).getTime();
      return submitted >= createdAt && submitted <= windowEnd;
    });

    if (candidates.length === 0) {
      claims.set(appt.appointment_id, false);
      continue;
    }

    const best = candidates.sort(
      (a, b) =>
        Math.abs(new Date(a.submitted_at).getTime() - doneAt) -
        Math.abs(new Date(b.submitted_at).getTime() - doneAt),
    )[0];

    used.add(best.feedback_id);
    claims.set(appt.appointment_id, true);
  }

  return claims;
}
