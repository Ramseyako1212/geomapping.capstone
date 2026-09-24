/**
 * WB06 — Real white-box test: bay collision
 * Run: npm run test:wb06
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import {
  applySchedulingBuffer,
  countOverlappingBlocks,
  holdEndForJob,
  intervalsOverlap,
} from '../../src/utils/bay-scheduling-core';

test('WB06 bay slot collision detected with 5-minute buffer', () => {
  const raw = [
    {
      bay_id: 'bay-1',
      start: new Date('2026-01-01T10:00:00Z'),
      end: new Date('2026-01-01T11:00:00Z'),
    },
  ];
  const buffered = applySchedulingBuffer(raw, 5);
  const newStart = new Date('2026-01-01T11:00:00Z');
  const newEnd = holdEndForJob(newStart, 60, 5);
  const overlaps = countOverlappingBlocks(buffered, newStart, newEnd);

  assert.equal(overlaps, 1);
  assert.equal(
    intervalsOverlap(
      new Date('2026-01-01T10:00:00Z'),
      new Date('2026-01-01T11:05:00Z'),
      newStart,
      newEnd
    ),
    true
  );
});
