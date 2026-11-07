import {
  enrichAppointmentWithLatenessPolicy,
  setNoteTag,
} from '../../src/utils/lateness-policy';
import {
  parseCategorizedFeedback,
  computeCategorizedStats,
} from '../../src/utils/feedback-parser';
import {
  UpdateArrivalStatusSchema,
  ApproveLatenessExceptionSchema,
  SubmitFeedbackSchema,
} from '../../src/validators/schemas';

describe('WB25: Appointment Lateness Policy, Reminders, and Categorized Feedback', () => {

  describe('WB25-1: Lateness Policy Helper and Note Tag Parsing', () => {
    it('correctly parses policy acceptance and version from notes', () => {
      const scheduled = new Date('2026-10-15T10:00:00.000Z');
      const appt: any = {
        appointment_id: 'appt-1',
        scheduled_datetime: scheduled.toISOString(),
        status: 'confirmed',
        notes: '[PolicyAccepted: v1.0, 2026-10-15T09:00:00.000Z] [ArrivalStatus: pending]',
      };

      const enriched = enrichAppointmentWithLatenessPolicy(appt);
      expect(enriched.policy_accepted).toBe(true);
      expect(enriched.policy_version).toBe('v1.0');
      expect(enriched.arrival_status).toBe('pending');
      expect(enriched.arrived_at).toBeNull();
      expect(enriched.is_voided).toBe(false);

      // Default grace period should end 5 minutes after scheduled time
      const expectedGraceEnd = new Date(scheduled.getTime() + 5 * 60 * 1000).toISOString();
      expect(enriched.grace_period_ends_at).toBe(expectedGraceEnd);
    });

    it('correctly extracts running_late report without extending grace period automatically', () => {
      const scheduled = new Date('2026-10-15T10:00:00.000Z');
      const lateReport = {
        reason: 'Heavy traffic on highway',
        comments: 'Will be delayed by 10 minutes',
        estimated_arrival_time: '10:15 AM',
        reported_at: '2026-10-15T09:55:00.000Z',
      };
      const appt: any = {
        appointment_id: 'appt-2',
        scheduled_datetime: scheduled.toISOString(),
        status: 'confirmed',
        notes: `[ArrivalStatus: running_late] [LateReport: ${JSON.stringify(lateReport)}]`,
      };

      const enriched = enrichAppointmentWithLatenessPolicy(appt);
      expect(enriched.arrival_status).toBe('running_late');
      expect(enriched.late_report).not.toBeNull();
      expect(enriched.late_report.reason).toBe('Heavy traffic on highway');
      expect(enriched.late_report.estimated_arrival_time).toBe('10:15 AM');

      // Crucial: Reporting late must NOT automatically extend the original 5-minute grace period!
      const originalGraceEnd = new Date(scheduled.getTime() + 5 * 60 * 1000).toISOString();
      expect(enriched.grace_period_ends_at).toBe(originalGraceEnd);
      expect(enriched.grace_exception).toBeNull();
    });

    it('extends grace period when an authorized owner exception is approved', () => {
      const scheduled = new Date('2026-10-15T10:00:00.000Z');
      const extendedGrace = new Date('2026-10-15T10:20:00.000Z').toISOString();
      const graceException = {
        approved: true,
        approved_by: 'Owner Mike',
        approved_at: '2026-10-15T09:58:00.000Z',
        reason: 'Customer phoned ahead with breakdown',
        additional_minutes: 15,
        extended_grace_ends_at: extendedGrace,
      };

      const appt: any = {
        appointment_id: 'appt-3',
        scheduled_datetime: scheduled.toISOString(),
        status: 'confirmed',
        notes: `[ArrivalStatus: running_late] [GraceException: ${JSON.stringify(graceException)}]`,
      };

      const enriched = enrichAppointmentWithLatenessPolicy(appt);
      expect(enriched.grace_exception).not.toBeNull();
      expect(enriched.grace_exception.approved).toBe(true);
      expect(enriched.grace_exception.approved_by).toBe('Owner Mike');
      expect(enriched.grace_period_ends_at).toBe(extendedGrace);
    });

    it('correctly parses arrived status and arrived_at timestamp', () => {
      const arrivedTime = '2026-10-15T10:03:00.000Z';
      const appt: any = {
        appointment_id: 'appt-4',
        scheduled_datetime: '2026-10-15T10:00:00.000Z',
        status: 'confirmed',
        notes: `[ArrivalStatus: arrived] [ArrivedAt: ${arrivedTime}]`,
      };

      const enriched = enrichAppointmentWithLatenessPolicy(appt);
      expect(enriched.arrival_status).toBe('arrived');
      expect(enriched.arrived_at).toBe(arrivedTime);
    });

    it('correctly identifies voided appointment with audit reason', () => {
      const appt: any = {
        appointment_id: 'appt-5',
        scheduled_datetime: '2026-10-15T10:00:00.000Z',
        status: 'voided',
        notes: '[ArrivalStatus: voided] [Voided: {"voided_at":"2026-10-15T10:06:00.000Z","reason":"exceeded_5min_grace_period"}]',
      };

      const enriched = enrichAppointmentWithLatenessPolicy(appt);
      expect(enriched.is_voided).toBe(true);
      expect(enriched.void_reason).toBe('exceeded_5min_grace_period');
      expect(enriched.voided_at).toBe('2026-10-15T10:06:00.000Z');
    });

    it('setNoteTag cleanly replaces existing tags and appends new ones', () => {
      let notes = 'Customer requested gentle wash [ArrivalStatus: pending]';
      notes = setNoteTag(notes, /\[ArrivalStatus:\s*[^\]]+\]/i, '[ArrivalStatus: on_the_way]');
      expect(notes).toBe('Customer requested gentle wash [ArrivalStatus: on_the_way]');

      notes = setNoteTag(notes, /\[Reminder10mSent:\s*[^\]]+\]/i, '[Reminder10mSent: 2026-10-15T09:50:00.000Z]');
      expect(notes).toContain('[Reminder10mSent: 2026-10-15T09:50:00.000Z]');
      expect(notes).toContain('[ArrivalStatus: on_the_way]');
    });
  });

  describe('WB25-2: Validation Schemas for Arrival & Exception Approvals', () => {
    it('validates UpdateArrivalStatusSchema with allowed arrival statuses', () => {
      const validOnTheWay = UpdateArrivalStatusSchema.safeParse({ arrival_status: 'on_the_way' });
      expect(validOnTheWay.success).toBe(true);

      const validLate = UpdateArrivalStatusSchema.safeParse({
        arrival_status: 'running_late',
        late_reason: 'Traffic congestion',
        late_comments: 'Stuck near downtown bridge',
        estimated_arrival_time: '15 minutes',
      });
      expect(validLate.success).toBe(true);

      const invalidStatus = UpdateArrivalStatusSchema.safeParse({ arrival_status: 'unknown_status' });
      expect(invalidStatus.success).toBe(false);
    });

    it('validates ApproveLatenessExceptionSchema requires reason and reasonable minutes', () => {
      const valid = ApproveLatenessExceptionSchema.safeParse({
        additional_minutes: 15,
        reason: 'Customer called and informed front desk',
      });
      expect(valid.success).toBe(true);

      const emptyReason = ApproveLatenessExceptionSchema.safeParse({
        additional_minutes: 15,
        reason: ' ',
      });
      expect(emptyReason.success).toBe(false);

      const negativeMinutes = ApproveLatenessExceptionSchema.safeParse({
        additional_minutes: -10,
        reason: 'Invalid duration',
      });
      expect(negativeMinutes.success).toBe(false);
    });
  });

  describe('WB25-3: Categorized Feedback Parsing and Statistical Aggregation', () => {
    it('isolates clean customer text from structured [CategorizedFeedback] tags', () => {
      const categorized = {
        overall_rating: 5,
        category_ratings: {
          service_quality: 5,
          staff_performance: 5,
          waiting_time: 4,
          facilities: 5,
          recommendations: 5,
        },
        positive_tags: ['Spotless exterior', 'Friendly staff', 'Comfortable lounge'],
        issue_tags: [],
      };
      const rawText = `[CategorizedFeedback: ${JSON.stringify(categorized)}]\nAmazing wash! The crew was super polite.`;

      const parsed = parseCategorizedFeedback(rawText);
      expect(parsed.cleanText).toBe('Amazing wash! The crew was super polite.');
      expect(parsed.categorized).not.toBeNull();
      expect(parsed.categorized?.overall_rating).toBe(5);
      expect(parsed.categorized?.category_ratings.service_quality).toBe(5);
      expect(parsed.categorized?.positive_tags).toContain('Spotless exterior');
    });

    it('computes accurate category rating averages and checklist tag frequencies', () => {
      const reviews = [
        {
          review_text: `[CategorizedFeedback: ${JSON.stringify({
            overall_rating: 5,
            category_ratings: { service_quality: 5, staff_performance: 5, waiting_time: 4, facilities: 4, recommendations: 5 },
            positive_tags: ['Spotless exterior', 'Fast turnaround'],
            issue_tags: [],
          })}]\nGreat!`,
        },
        {
          review_text: `[CategorizedFeedback: ${JSON.stringify({
            overall_rating: 4,
            category_ratings: { service_quality: 4, staff_performance: 4, waiting_time: 3, facilities: 4, recommendations: 4 },
            positive_tags: ['Spotless exterior'],
            issue_tags: ['Slight delay'],
          })}]\nGood overall`,
        },
        {
          // Legacy review with only emoji rating
          review_text: 'Decent wash',
          emoji_rating: 'Neutral',
        },
      ];

      const stats = computeCategorizedStats(reviews);
      expect(stats.total_reviews_evaluated).toBe(3);
      // (5 + 4 + 3) / 3 = 4.0
      expect(stats.overall_average).toBe(4.0);
      // Service quality: (5 + 4) / 2 = 4.5
      expect(stats.category_averages.service_quality).toBe(4.5);
      // Staff performance: (5 + 4) / 2 = 4.5
      expect(stats.category_averages.staff_performance).toBe(4.5);
      // Waiting time: (4 + 3) / 2 = 3.5
      expect(stats.category_averages.waiting_time).toBe(3.5);

      // Positive tag frequencies
      expect(stats.positive_tags_frequency['Spotless exterior']).toBe(2);
      expect(stats.positive_tags_frequency['Fast turnaround']).toBe(1);

      // Issue tag frequencies
      expect(stats.issue_tags_frequency['Slight delay']).toBe(1);
    });
  });

  describe('WB25-4: End-to-End Lateness Policy Edge Cases', () => {
    it('grace period calculation handles daylight/timezone transitions safely', () => {
      const scheduledIso = '2026-10-15T02:00:00.000Z';
      const appt: any = {
        appointment_id: 'appt-edge-1',
        scheduled_datetime: scheduledIso,
        status: 'confirmed',
      };
      const enriched = enrichAppointmentWithLatenessPolicy(appt);
      const expectedEnd = new Date(new Date(scheduledIso).getTime() + 5 * 60 * 1000).toISOString();
      expect(enriched.grace_period_ends_at).toBe(expectedEnd);
    });

    it('customer who already arrived is never flagged as voided or subject to grace expiration', () => {
      const scheduledIso = '2026-10-15T02:00:00.000Z';
      const appt: any = {
        appointment_id: 'appt-edge-2',
        scheduled_datetime: scheduledIso,
        status: 'confirmed',
        notes: '[ArrivalStatus: arrived] [ArrivedAt: 2026-10-15T02:02:15.000Z]',
      };
      const enriched = enrichAppointmentWithLatenessPolicy(appt);
      expect(enriched.arrival_status).toBe('arrived');
      expect(enriched.is_voided).toBe(false);
    });
  });
});
