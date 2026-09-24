/**
 * WB03 — Real white-box test: role middleware
 * Run: npm run test:wb03
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

import { roleMiddleware } from '../../src/middleware/auth';

function runRoleCheck(role: 'customer' | 'admin', allowed: string[]) {
  const req: any = {
    user: { user_id: '00000000-0000-4000-8000-000000000001', email: 'wb@test.com', role },
    path: '/api/admin/users',
    originalUrl: '/api/admin/users',
    method: 'GET',
  };
  let status = 200;
  let body: any = {};
  const res: any = {
    status(code: number) {
      status = code;
      return res;
    },
    json(payload: any) {
      body = payload;
      return res;
    },
  };
  let nextCalled = false;
  roleMiddleware(allowed)(req, res, () => {
    nextCalled = true;
  });
  return { status: nextCalled ? 200 : status, body };
}

test('WB03 roleMiddleware blocks customer on admin route with 403', () => {
  const customer = runRoleCheck('customer', ['admin']);
  const admin = runRoleCheck('admin', ['admin']);

  assert.equal(customer.status, 403);
  assert.match(String(customer.body.error), /Forbidden/i);
  assert.equal(admin.status, 200);
});
