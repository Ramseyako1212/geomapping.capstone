/**
 * Pure-logic tests for bay overlap, buffer, and assignment.
 * Run: npm run test:bays  (from packages/backend)
 */
import assert from 'assert';
import {
  applySchedulingBuffer,
  countOverlappingBlocks,
  holdEndForJob,
  intervalsOverlap,
  listBayAvailability,
  pickFreeBayId,
  withShopBayLock,
} from '../utils/bay-scheduling-core';

function d(iso: string): Date {
  return new Date(iso);
}

async function run() {
  assert.strictEqual(
    intervalsOverlap(d('2026-01-01T10:00:00Z'), d('2026-01-01T11:00:00Z'), d('2026-01-01T11:00:00Z'), d('2026-01-01T12:00:00Z')),
    false,
    'adjacent jobs do not overlap without buffer'
  );
  assert.strictEqual(
    intervalsOverlap(d('2026-01-01T10:00:00Z'), d('2026-01-01T11:05:00Z'), d('2026-01-01T11:00:00Z'), d('2026-01-01T12:00:00Z')),
    true,
    '5-minute buffer on previous job blocks 11:00 start'
  );

  const raw = [
    {
      bay_id: 'bay-1',
      start: d('2026-01-01T10:00:00Z'),
      end: d('2026-01-01T11:00:00Z'),
    },
  ];
  const buffered = applySchedulingBuffer(raw, 5);
  assert.strictEqual(buffered[0].end.toISOString(), '2026-01-01T11:05:00.000Z');

  const newStart = d('2026-01-01T11:00:00Z');
  const newEnd = holdEndForJob(newStart, 60, 5);
  assert.strictEqual(
    countOverlappingBlocks(buffered, newStart, newEnd),
    1,
    'buffered previous job counts as overlap at 11:00'
  );
  assert.strictEqual(
    countOverlappingBlocks(raw, newStart, holdEndForJob(newStart, 60, 5)),
    0,
    'unbuffered previous job would incorrectly allow 11:00'
  );

  const bays = [
    { bay_id: 'a', bay_number: 1, label: 'Bay 1' },
    { bay_id: 'b', bay_number: 2, label: 'Bay 2' },
  ];
  const occupied = applySchedulingBuffer(
    [{ bay_id: 'a', start: d('2026-01-01T10:00:00Z'), end: d('2026-01-01T11:00:00Z') }],
    5
  );
  const options = listBayAvailability(bays, occupied, newStart, newEnd, 2);
  assert.strictEqual(options.find((x) => x.bay_id === 'a')?.is_available, false);
  assert.strictEqual(options.find((x) => x.bay_id === 'b')?.is_available, true);

  const picked = pickFreeBayId(bays, occupied, newStart, newEnd, 2, 'a');
  assert.strictEqual(picked, 'b', 'preferred bay A blocked, fall back to B');

  const preferredFree = pickFreeBayId(bays, occupied, newStart, newEnd, 2, 'b');
  assert.strictEqual(preferredFree, 'b');

  const mustHaveA = pickFreeBayId(bays, occupied, newStart, newEnd, 2, 'a', true);
  assert.strictEqual(mustHaveA, null, 'requirePreferred must not fall back when A is blocked');

  let running = 0;
  let maxRunning = 0;
  await Promise.all(
    [1, 2, 3].map(() =>
      withShopBayLock('shop-1', async () => {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 20));
        running -= 1;
      })
    )
  );
  assert.strictEqual(maxRunning, 1, 'shop lock must serialize concurrent assigners');

  console.log('✅ bay-scheduling-core tests passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
