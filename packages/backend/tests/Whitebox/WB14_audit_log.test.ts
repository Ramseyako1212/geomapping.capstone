/**
 * WB14 — Real white-box test: audit log (live database)
 * Run: npm run test:wb14
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

import { AuditService, toActorRole } from '../../src/services/audit';
import supabase from '../../src/config/supabase';

test('WB14 AuditService writes real row to system_logs table', async () => {
  assert.equal(toActorRole('admin'), 'admin');

  const action = `WHITEBOX_WB14_${Date.now()}`;
  await AuditService.log({
    action_type: action,
    actor_id: '00000000-0000-4000-8000-000000000099',
    actor_role: 'system',
    target_id: 'wb14-target',
    target_type: 'whitebox_test',
    details: { live: true, at: new Date().toISOString() },
    severity: 'info',
  });

  const { data, error } = await supabase
    .from('system_logs')
    .select('log_id, action_type, created_at')
    .eq('action_type', action)
    .maybeSingle();

  assert.ok(!error, error?.message);
  assert.ok(data?.log_id);

  await supabase.from('system_logs').delete().eq('log_id', data!.log_id);
});
