/**
 * Lateness Policy & Arrival Status Helper
 * Provides durable serialization and parsing of appointment lateness policies,
 * arrival statuses, late reports, grace period extensions, and auto-void tracking.
 */

export type ArrivalStatus = 'pending' | 'on_the_way' | 'running_late' | 'arrived';

export interface LateReportData {
  reason: string;
  comments?: string;
  estimated_arrival_time?: string;
  reported_at: string;
  contact_preference?: string;
  person_contacted?: string;
}

export interface GraceExceptionData {
  approved: boolean;
  approved_by: string;
  approved_at: string;
  reason: string;
  additional_minutes: number;
  extended_grace_ends_at: string;
}

export interface VoidedData {
  voided_at: string;
  reason: string;
}

export interface LatenessPolicyEnrichment {
  policy_accepted: boolean;
  policy_version: string | null;
  policy_accepted_at: string | null;
  arrival_status: ArrivalStatus;
  arrived_at: string | null;
  late_report: LateReportData | null;
  grace_exception: GraceExceptionData | null;
  is_voided: boolean;
  voided_at: string | null;
  void_reason: string | null;
  grace_period_ends_at: string | null;
  reminder_10m_sent: boolean;
  reminder_10m_sent_at: string | null;
}

/**
 * Enriches an appointment row by parsing lateness policy metadata from `notes`.
 */
export function enrichAppointmentWithLatenessPolicy(appt: any): any {
  if (!appt) return appt;
  const notesStr = String(appt.notes || '');

  // 1. Policy Acceptance
  let policyAccepted = false;
  let policyVersion: string | null = null;
  let policyAcceptedAt: string | null = null;
  const policyMatch = notesStr.match(/\[PolicyAccepted:\s*([^,\]]+)(?:,\s*([^\]]+))?\]/i);
  if (policyMatch) {
    policyAccepted = true;
    policyVersion = policyMatch[1].trim();
    policyAcceptedAt = policyMatch[2] ? policyMatch[2].trim() : null;
  }

  // 2. Arrival Status
  let arrivalStatus: ArrivalStatus = 'pending';
  const arrivalMatch = notesStr.match(/\[ArrivalStatus:\s*(pending|on_the_way|running_late|arrived)\]/i);
  if (arrivalMatch) {
    arrivalStatus = arrivalMatch[1].toLowerCase() as ArrivalStatus;
  }

  // Arrived At
  let arrivedAt: string | null = null;
  const arrivedMatch = notesStr.match(/\[ArrivedAt:\s*([^\]]+)\]/i);
  if (arrivedMatch) {
    arrivedAt = arrivedMatch[1].trim();
    arrivalStatus = 'arrived';
  }

  // 3. Late Report
  let lateReport: LateReportData | null = null;
  const lateMatch = notesStr.match(/\[LateReport:\s*(\{.*?\})\]/);
  if (lateMatch) {
    try {
      lateReport = JSON.parse(lateMatch[1]);
      if (arrivalStatus === 'pending') {
        arrivalStatus = 'running_late';
      }
    } catch (_) {}
  }

  // 4. Grace Period Exception
  let graceException: GraceExceptionData | null = null;
  const exceptionMatch = notesStr.match(/\[GraceException:\s*(\{.*?\})\]/);
  if (exceptionMatch) {
    try {
      graceException = JSON.parse(exceptionMatch[1]);
    } catch (_) {}
  }

  // 5. Voided Status
  let isVoided = appt.status === 'voided';
  let voidedAt: string | null = null;
  let voidReason: string | null = null;
  const voidMatch = notesStr.match(/\[Voided:\s*(\{.*?\})\]/);
  if (voidMatch) {
    try {
      const parsedVoid = JSON.parse(voidMatch[1]);
      isVoided = true;
      voidedAt = parsedVoid.voided_at || null;
      voidReason = parsedVoid.reason || null;
    } catch (_) {}
  }

  // 6. 10-Minute Reminder Sent
  let reminder10mSent = false;
  let reminder10mSentAt: string | null = null;
  const reminderMatch = notesStr.match(/\[Reminder10mSent:\s*([^\]]+)\]/i);
  if (reminderMatch) {
    reminder10mSent = true;
    reminder10mSentAt = reminderMatch[1].trim();
  }

  // 7. Calculate effective grace period ends at (5 min from scheduled, or extended by exception)
  let effectiveGraceEnd: string | null = null;
  if (appt.scheduled_datetime) {
    const scheduledTime = new Date(appt.scheduled_datetime).getTime();
    if (!isNaN(scheduledTime)) {
      if (graceException?.approved && graceException.extended_grace_ends_at) {
        effectiveGraceEnd = graceException.extended_grace_ends_at;
      } else {
        effectiveGraceEnd = new Date(scheduledTime + 5 * 60 * 1000).toISOString();
      }
    }
  }

  appt.policy_accepted = policyAccepted;
  appt.policy_version = policyVersion;
  appt.policy_accepted_at = policyAcceptedAt;
  appt.arrival_status = arrivalStatus;
  appt.arrived_at = arrivedAt;
  appt.late_report = lateReport;
  appt.grace_exception = graceException;
  appt.is_voided = isVoided;
  appt.voided_at = voidedAt;
  appt.void_reason = voidReason;
  appt.grace_period_ends_at = effectiveGraceEnd;
  appt.reminder_10m_sent = reminder10mSent;
  appt.reminder_10m_sent_at = reminder10mSentAt;

  return appt;
}

/**
 * Appends or updates a metadata tag in an existing notes string.
 */
export function setNoteTag(existingNotes: string | null | undefined, tagPattern: RegExp, newTag: string): string {
  const current = String(existingNotes || '').trim();
  if (tagPattern.test(current)) {
    return current.replace(tagPattern, newTag).trim();
  }
  return current.length > 0 ? `${current} ${newTag}` : newTag;
}
