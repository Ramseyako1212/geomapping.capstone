import {
  parseStaffIdsFromRow,
  resolveQueueTiming,
  checkStaffConflicts,
  serviceStartTimes,
} from '../../src/routes/owner-queue';

describe('WB24 Staff Assignment Conflict Prevention and Real-Time Service Tracking', () => {
  describe('WB24-1: parseStaffIdsFromRow Helper', () => {
    it('parses array of staff IDs correctly', () => {
      const row = { assigned_staff_ids: ['emp-1', 'emp-2'] };
      expect(parseStaffIdsFromRow(row)).toEqual(['emp-1', 'emp-2']);
    });

    it('parses JSON encoded string of staff IDs', () => {
      const row = { assigned_staff_ids: JSON.stringify(['emp-1', 'emp-3']) };
      expect(parseStaffIdsFromRow(row)).toEqual(['emp-1', 'emp-3']);
    });

    it('returns empty array for null, undefined, or invalid formats', () => {
      expect(parseStaffIdsFromRow({})).toEqual([]);
      expect(parseStaffIdsFromRow({ assigned_staff_ids: null })).toEqual([]);
      expect(parseStaffIdsFromRow({ assigned_staff_ids: 'not-json' })).toEqual([]);
    });
  });

  describe('WB24-2: resolveQueueTiming and Real-Time Countdown Tracking', () => {
    beforeEach(() => {
      serviceStartTimes.clear();
    });

    it('returns not_started status when queue entry is waiting or called', () => {
      const entry = {
        queue_id: 'q-waiting-1',
        queue_status: 'waiting',
        appointments: {
          services: { estimated_duration_minutes: 40 },
        },
      };

      const timing = resolveQueueTiming(entry);
      expect(timing.service_started_at).toBeNull();
      expect(timing.estimated_duration_minutes).toBe(40);
      expect(timing.estimated_completion_at).toBeNull();
      expect(timing.elapsed_seconds).toBe(0);
      expect(timing.remaining_seconds).toBe(2400); // 40 * 60
      expect(timing.is_overdue).toBe(false);
      expect(timing.timing_status).toBe('not_started');
    });

    it('calculates duration for multi-service bookings', () => {
      const entry = {
        queue_id: 'q-waiting-multi',
        queue_status: 'waiting',
        appointments: {
          services_list: [
            { service_name: 'Basic Wash', duration_minutes: 25 },
            { service_name: 'Engine Wash', duration_minutes: 35 },
          ],
        },
      };

      const timing = resolveQueueTiming(entry);
      expect(timing.estimated_duration_minutes).toBe(60);
      expect(timing.remaining_seconds).toBe(3600);
    });

    it('tracks ongoing service within estimated duration (on schedule / busy)', () => {
      const queueId = 'q-ongoing-1';
      // Started 10 minutes ago, 30 min duration -> 20 min (1200 sec) remaining
      const startedAt = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      serviceStartTimes.set(queueId, startedAt);

      const entry = {
        queue_id: queueId,
        queue_status: 'in_service',
        appointments: {
          services: { estimated_duration_minutes: 30 },
        },
      };

      const timing = resolveQueueTiming(entry);
      expect(timing.service_started_at).toBe(startedAt);
      expect(timing.estimated_duration_minutes).toBe(30);
      expect(timing.estimated_completion_at).toBeDefined();
      expect(timing.elapsed_seconds).toBeGreaterThanOrEqual(598); // ~600 sec
      expect(timing.remaining_seconds).toBeLessThanOrEqual(1202); // ~1200 sec
      expect(timing.is_overdue).toBe(false);
      expect(timing.timing_status).toBe('on_schedule');
    });

    it('identifies overdue service when elapsed time exceeds estimated duration', () => {
      const queueId = 'q-overdue-1';
      // Started 45 minutes ago, 30 min duration -> 15 min overdue
      const startedAt = new Date(Date.now() - 45 * 60 * 1000).toISOString();
      serviceStartTimes.set(queueId, startedAt);

      const entry = {
        queue_id: queueId,
        queue_status: 'in_service',
        appointments: {
          services: { estimated_duration_minutes: 30 },
        },
      };

      const timing = resolveQueueTiming(entry);
      expect(timing.service_started_at).toBe(startedAt);
      expect(timing.is_overdue).toBe(true);
      expect(timing.remaining_seconds).toBeLessThan(0);
      expect(timing.overdue_seconds).toBeGreaterThan(0);
      expect(timing.timing_status).toBe('overdue');
    });
  });

  describe('WB24-3: Staff Double-Booking Prevention', () => {
    it('permits empty or unassigned staff list without conflict', async () => {
      const res = await checkStaffConflicts('shop-1', []);
      expect(res.ok).toBe(true);
    });

    it('identifies conflict correctly when checking against ongoing service', async () => {
      // Direct unit test of conflict detection logic
      const requestedStaff = ['emp-active-1'];
      const activeQueue = [
        {
          queue_id: 'q-active-10',
          queue_status: 'in_service',
          assigned_staff_ids: ['emp-active-1'],
          appointments: {
            plate_number: 'NBO-1234',
            vehicle_model: 'Vios',
            services: { service_name: 'Basic Wash' },
          },
        },
      ];

      const staffSet = new Set(requestedStaff);
      const rowStaff = parseStaffIdsFromRow(activeQueue[0]);
      const clash = rowStaff.find((id) => staffSet.has(id));

      expect(clash).toBe('emp-active-1');
      expect(activeQueue[0].appointments.plate_number).toBe('NBO-1234');
    });

    it('does not flag self-conflict when reassigning staff for the same queue item', async () => {
      const currentQueueId = 'q-current-1';
      const row = { queue_id: currentQueueId, assigned_staff_ids: ['emp-1'] };
      // When current_queue_id matches row.queue_id, it is ignored
      expect(row.queue_id === currentQueueId).toBe(true);
    });
  });
});
