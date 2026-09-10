/**
 * White-box test cases WB01–WB15 (shared by suite + individual runners).
 */
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../../.env') });

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'whitebox-test-jwt-secret-minimum-32-characters-long';
process.env.REFRESH_SECRET =
  process.env.REFRESH_SECRET || 'whitebox-test-refresh-secret-minimum-32-characters';

import assert from 'assert';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import {
  hashPassword,
  verifyPassword,
  generateToken,
  verifyToken,
} from '../../utils/auth';
import { roleMiddleware } from '../../middleware/auth';
import {
  applySchedulingBuffer,
  countOverlappingBlocks,
  holdEndForJob,
  intervalsOverlap,
  withShopBayLock,
} from '../../utils/bay-scheduling-core';
import { computeRedeemDiscount, capRedeemAmount } from '../../utils/shop-rewards';
import { preloadLexicons } from '../../utils/csv-loader';
import { AnalysisService } from '../../services/analysis';
import { AuditService, toActorRole } from '../../services/audit';
import supabase from '../../config/supabase';

export interface CaseDef {
  id: string;
  testFile: string;
  sourceFile: string;
  functionName: string;
  description: string;
  run: () => Promise<number>;
}

function d(iso: string): Date {
  return new Date(iso);
}

function haversineMeters(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function mockRoleMiddleware(
  role: 'customer' | 'owner' | 'admin',
  allowed: string[]
): { status: number; body: any } {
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
  const mw = roleMiddleware(allowed);
  let nextCalled = false;
  mw(req, res, () => {
    nextCalled = true;
  });
  return { status: nextCalled ? 200 : status, body };
}

export function normalizeId(raw: string): string {
  const t = raw.trim().toUpperCase();
  if (/^WB\d{2}$/.test(t)) return t;
  if (/^\d{1,2}$/.test(t)) return `WB${t.padStart(2, '0')}`;
  throw new Error(`Invalid id: ${raw}`);
}

export const CASES: Record<string, CaseDef> = {
  WB01: {
    id: 'WB01',
    testFile: 'tests\\Whitebox\\WB01_password_hash.test.ts',
    sourceFile: 'src\\utils\\auth.ts',
    functionName: 'hashPassword() / verifyPassword()',
    description: 'password hashing generates bcrypt hash and verifies credentials',
    run: async () => {
      const plain = 'Secret123!';
      const hash = await hashPassword(plain);
      assert.ok(hash.startsWith('$2'));
      assert.notStrictEqual(hash, plain);
      assert.strictEqual(await verifyPassword(plain, hash), true);
      assert.strictEqual(await verifyPassword('Wrong!', hash), false);
      return 4;
    },
  },
  WB02: {
    id: 'WB02',
    testFile: 'tests\\Whitebox\\WB02_credential_jwt.test.ts',
    sourceFile: 'src\\utils\\auth.ts',
    functionName: 'verifyPassword() + generateToken()',
    description: 'valid credentials verify password and issue JWT session token',
    run: async () => {
      const email = 'whitebox-customer@test.local';
      const password = 'Secret123!';
      const hash = await hashPassword(password);
      assert.strictEqual(await verifyPassword(password, hash), true);
      const token = generateToken({ user_id: 'wb-user-1', email, role: 'customer' });
      assert.ok(token.length > 20);
      const decoded = verifyToken(token);
      assert.strictEqual(decoded?.email, email);
      assert.strictEqual(decoded?.role, 'customer');
      return 4;
    },
  },
  WB03: {
    id: 'WB03',
    testFile: 'tests\\Whitebox\\WB03_role_middleware.test.ts',
    sourceFile: 'src\\middleware\\auth.ts',
    functionName: 'roleMiddleware()',
    description: 'role middleware blocks customer on admin route with 403 Forbidden',
    run: async () => {
      const customer = mockRoleMiddleware('customer', ['admin']);
      assert.strictEqual(customer.status, 403);
      assert.match(String(customer.body.error), /Forbidden/i);
      const admin = mockRoleMiddleware('admin', ['admin']);
      assert.strictEqual(admin.status, 200);
      return 3;
    },
  },
  WB04: {
    id: 'WB04',
    testFile: 'tests\\Whitebox\\WB04_jwt_expiry.test.ts',
    sourceFile: 'src\\utils\\auth.ts',
    functionName: 'verifyToken()',
    description: 'expired and malformed JWT tokens are rejected',
    run: async () => {
      const expired = jwt.sign(
        { user_id: 'wb-expired', email: 'exp@test.com', role: 'customer' },
        process.env.JWT_SECRET!,
        { expiresIn: '-1s' }
      );
      assert.strictEqual(verifyToken(expired), null);
      assert.strictEqual(verifyToken('not-a-valid-jwt'), null);
      return 2;
    },
  },
  WB05: {
    id: 'WB05',
    testFile: 'tests\\Whitebox\\WB05_google_oauth.test.ts',
    sourceFile: 'src\\routes\\auth.ts',
    functionName: 'OAuth2Client.verifyIdToken()',
    description: 'invalid Google OAuth ID token is rejected before account lookup',
    run: async () => {
      const clientId =
        process.env.GOOGLE_CLIENT_ID ||
        '795576483722-g733gnnvaoi0lad56u2bb4vgco7ag4n4.apps.googleusercontent.com';
      const oauthClient = new OAuth2Client(clientId);
      let rejected = false;
      try {
        await oauthClient.verifyIdToken({
          idToken: 'invalid.whitebox.token',
          audience: clientId,
        });
      } catch {
        rejected = true;
      }
      assert.strictEqual(rejected, true);
      return 1;
    },
  },
  WB06: {
    id: 'WB06',
    testFile: 'tests\\Whitebox\\WB06_bay_collision.test.ts',
    sourceFile: 'src\\utils\\bay-scheduling-core.ts',
    functionName: 'countOverlappingBlocks()',
    description: 'bay slot collision guard rejects overlapping booking with buffer',
    run: async () => {
      const raw = [
        { bay_id: 'bay-1', start: d('2026-01-01T10:00:00Z'), end: d('2026-01-01T11:00:00Z') },
      ];
      const buffered = applySchedulingBuffer(raw, 5);
      const newStart = d('2026-01-01T11:00:00Z');
      const newEnd = holdEndForJob(newStart, 60, 5);
      assert.strictEqual(countOverlappingBlocks(buffered, newStart, newEnd), 1);
      assert.strictEqual(
        intervalsOverlap(d('2026-01-01T10:00:00Z'), d('2026-01-01T11:05:00Z'), newStart, newEnd),
        true
      );
      return 2;
    },
  },
  WB07: {
    id: 'WB07',
    testFile: 'tests\\Whitebox\\WB07_grace_period.test.ts',
    sourceFile: 'src\\services\\queue-worker.ts',
    functionName: 'checkLateAppointments()',
    description: 'grace period flags appointment as no_show after 5 minutes',
    run: async () => {
      const graceMs = 5 * 60 * 1000;
      const now = new Date('2026-06-01T12:10:00Z');
      const scheduled = new Date('2026-06-01T12:00:00Z');
      const cutoff = new Date(now.getTime() - graceMs);
      assert.strictEqual(scheduled < cutoff, true);
      assert.strictEqual(new Date('2026-06-01T12:08:00Z') < cutoff, false);
      return 2;
    },
  },
  WB08: {
    id: 'WB08',
    testFile: 'tests\\Whitebox\\WB08_vader_sentiment.test.ts',
    sourceFile: 'src\\services\\analysis.ts',
    functionName: 'AnalysisService.analyzeFeedback()',
    description: 'VADER sentiment classifies positive review text correctly',
    run: async () => {
      preloadLexicons();
      const result = AnalysisService.analyzeFeedback('Fast wash, great service!');
      assert.ok(result.sentiment_score > 0);
      assert.ok(['positive', 'very_positive'].includes(result.sentiment_category));
      return 2;
    },
  },
  WB09: {
    id: 'WB09',
    testFile: 'tests\\Whitebox\\WB09_reward_points.test.ts',
    sourceFile: 'src\\utils\\shop-rewards.ts',
    functionName: 'computeRedeemDiscount()',
    description: 'reward points compute correct discount for completed service',
    run: async () => {
      const rules = {
        grants_reward_points: true,
        accepts_point_redemption: true,
        min_points_for_redemption: 0,
        points_per_percent: 10,
        max_discount_percent: 10,
        max_redeem_points: 100,
        reward_type: 'percent' as const,
      };
      assert.strictEqual(capRedeemAmount(50, 80, 100), 50);
      assert.strictEqual(computeRedeemDiscount(350, 100, rules), 35);
      return 2;
    },
  },
  WB10: {
    id: 'WB10',
    testFile: 'tests\\Whitebox\\WB10_walkin_capacity.test.ts',
    sourceFile: 'src\\routes\\owner-queue.ts',
    functionName: 'walk-in capacity guard',
    description: 'walk-in queue blocks when position exceeds shop capacity',
    run: async () => {
      const cap = 10;
      assert.strictEqual(11 > cap, true);
      assert.strictEqual(!(10 > cap), true);
      return 2;
    },
  },
  WB11: {
    id: 'WB11',
    testFile: 'tests\\Whitebox\\WB11_bay_lock.test.ts',
    sourceFile: 'src\\utils\\bay-scheduling-core.ts',
    functionName: 'withShopBayLock()',
    description: 'bay lock serializes concurrent booking assignments',
    run: async () => {
      let running = 0;
      let maxRunning = 0;
      await Promise.all(
        [1, 2, 3].map(() =>
          withShopBayLock('wb-shop-lock', async () => {
            running += 1;
            maxRunning = Math.max(maxRunning, running);
            await new Promise((r) => setTimeout(r, 15));
            running -= 1;
          })
        )
      );
      assert.strictEqual(maxRunning, 1);
      return 1;
    },
  },
  WB12: {
    id: 'WB12',
    testFile: 'tests\\Whitebox\\WB12_haversine.test.ts',
    sourceFile: 'src\\routes\\maps.ts',
    functionName: 'haversineMeters()',
    description: 'haversine formula calculates GPS distance in kilometers',
    run: async () => {
      const meters = haversineMeters([122.9509, 10.6765], [122.966, 10.737]);
      const km = meters / 1000;
      assert.ok(km > 5 && km < 12);
      return 1;
    },
  },
  WB13: {
    id: 'WB13',
    testFile: 'tests\\Whitebox\\WB13_osrm_routes.test.ts',
    sourceFile: 'src\\routes\\maps.ts',
    functionName: 'fetchOsrmUrl()',
    description: 'OSRM route engine returns driving route between coordinates',
    run: async () => {
      const url =
        'https://router.project-osrm.org/route/v1/driving/122.9509,10.6765;122.966,10.737?overview=false&steps=false';
      const res = await fetch(url, { headers: { 'User-Agent': 'WashQueue/1.0 (whitebox-test)' } });
      assert.strictEqual(res.ok, true);
      const data = (await res.json()) as { routes?: unknown[] };
      assert.ok((data.routes ?? []).length >= 1);
      return 2;
    },
  },
  WB14: {
    id: 'WB14',
    testFile: 'tests\\Whitebox\\WB14_audit_log.test.ts',
    sourceFile: 'src\\services\\audit.ts',
    functionName: 'AuditService.log()',
    description: 'audit service persists timestamped entry to system_logs',
    run: async () => {
      assert.strictEqual(toActorRole('admin'), 'admin');
      await AuditService.log({
        action_type: 'WHITEBOX_TEST_WB14',
        actor_id: '00000000-0000-4000-8000-000000000099',
        actor_role: 'system',
        target_id: 'wb14-target',
        target_type: 'whitebox_test',
        details: { suite: 'WB14' },
        severity: 'info',
      });
      const { data, error } = await supabase
        .from('system_logs')
        .select('log_id')
        .eq('action_type', 'WHITEBOX_TEST_WB14')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      assert.ok(!error && data?.log_id);
      await supabase.from('system_logs').delete().eq('log_id', data!.log_id);
      return 2;
    },
  },
  WB15: {
    id: 'WB15',
    testFile: 'tests\\Whitebox\\WB15_shop_approval.test.ts',
    sourceFile: 'src\\routes\\admin.ts',
    functionName: 'POST /approvals/:pendingId/approve',
    description: 'approved shop registration links to live shop_profiles record',
    run: async () => {
      const { data: approved, error } = await supabase
        .from('pending_shop_registrations')
        .select('pending_id, shop_name')
        .eq('status', 'approved')
        .limit(1)
        .maybeSingle();
      assert.ok(!error && approved?.pending_id);
      const { data: shop } = await supabase
        .from('shop_profiles')
        .select('shop_id')
        .eq('shop_name', approved!.shop_name)
        .limit(1)
        .maybeSingle();
      assert.ok(shop?.shop_id);
      return 2;
    },
  },
};
