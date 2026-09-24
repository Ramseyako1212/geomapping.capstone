/**
 * WB20 — Password reset links stay on the PWA host and ignore ngrok/localhost in prod.
 * Run: npm run test:wb20
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import {
  buildPasswordResetLink,
  isMissingRelationError,
  isUntrustedResetRedirectHost,
  passwordResetPath,
  pwaPasswordResetRedirect,
  resolvePasswordResetOrigin,
} from '../../src/utils/password-reset';
import { generateResetToken, verifyResetToken, passwordHashFingerprint } from '../../src/utils/auth';

test('WB20 production reset links use the PWA hash route on washqueue.online', () => {
  const link = buildPasswordResetLink({
    token: 'abc.def.ghi',
    app: 'mobile',
    redirectBase: 'https://washqueue.online',
    frontendUrl: 'https://washqueue-api.fly.dev',
    production: true,
  });
  assert.equal(
    link,
    'https://washqueue.online/#/reset-password?token=abc.def.ghi',
  );
});

test('WB20 production ignores localhost, ngrok, and empty redirect_base', () => {
  assert.equal(
    resolvePasswordResetOrigin({
      redirectBase: 'http://localhost',
      frontendUrl: 'https://washqueue.online',
      production: true,
    }),
    'https://washqueue.online',
  );
  assert.equal(
    resolvePasswordResetOrigin({
      redirectBase: 'https://matcher-overbook-untwist.ngrok-free.dev',
      frontendUrl: 'https://washqueue.online',
      production: true,
    }),
    'https://washqueue.online',
  );
  assert.equal(
    isUntrustedResetRedirectHost('127.0.0.1', true),
    true,
  );
  const link = buildPasswordResetLink({
    token: 'tok',
    app: 'owner',
    redirectBase: 'http://localhost:3002',
    frontendUrl: 'https://washqueue.online',
    production: true,
  });
  assert.match(link, /^https:\/\/washqueue\.online\/#\/reset-password\?token=tok$/);
});

test('WB20 admin dashboard keeps a path route; PWA owner uses the hash route', () => {
  assert.equal(
    passwordResetPath('https://washqueue-admin.fly.dev', 'admin'),
    '/reset-password',
  );
  assert.equal(
    passwordResetPath('https://washqueue.online', 'owner'),
    '/#/reset-password',
  );
  assert.equal(
    passwordResetPath('https://washqueue.online', 'customer'),
    '/#/reset-password',
  );

  const adminLink = buildPasswordResetLink({
    token: 'admin-tok',
    app: 'admin',
    redirectBase: null,
    frontendUrl: 'https://washqueue.online',
    adminUrl: 'https://washqueue-admin.fly.dev',
    production: true,
  });
  assert.equal(
    adminLink,
    'https://washqueue-admin.fly.dev/reset-password?token=admin-tok',
  );
});

test('WB20 path URLs redirect to Flutter hash routes', () => {
  assert.equal(pwaPasswordResetRedirect('/forgot-password'), '/#/forgot-password');
  assert.equal(
    pwaPasswordResetRedirect('/reset-password', 'abc def'),
    '/#/reset-password?token=abc%20def',
  );
});

test('WB20 missing-table errors are detected without leaking schema details', () => {
  assert.equal(
    isMissingRelationError({
      code: 'PGRST205',
      message: "Could not find the table 'public.password_reset_tokens' in the schema cache",
    }),
    true,
  );
  assert.equal(isMissingRelationError({ message: 'invalid reset token' }), false);
});

test('WB20 signed reset tokens verify email and hash fingerprint', () => {
  const fp = passwordHashFingerprint('$2b$10$abcdefghijklmnopqrstuv');
  const token = generateResetToken('owner@example.com', {
    userId: 'user-1',
    pwdFp: fp,
  });
  const claims = verifyResetToken(token);
  assert.ok(claims);
  assert.equal(claims?.email, 'owner@example.com');
  assert.equal(claims?.userId, 'user-1');
  assert.equal(claims?.pwdFp, fp);
  assert.equal(verifyResetToken('not-a-token'), null);
});
