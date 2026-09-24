/**
 * WB19 — PWA Google sign-in stays on the public site (no ngrok bridge).
 * Run: npm run test:wb19
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'path';
import {
  getGoogleOAuthRedirectUri,
  getGoogleOAuthRedirectUriForHost,
} from '../../src/config/env';

const SIGN_IN_JS = path.join(__dirname, '../../public/google-sign-in.js');

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('WB19 production redirect ignores the ngrok bridge', () => {
  withEnv(
    {
      NODE_ENV: 'production',
      GOOGLE_OAUTH_REDIRECT_URI: undefined,
      GOOGLE_OAUTH_BRIDGE_ORIGIN: undefined,
      NGROK_DOMAIN: 'matcher-overbook-untwist.ngrok-free.dev',
      FRONTEND_URL: 'https://washqueue-api.fly.dev',
    },
    () => {
      assert.equal(
        getGoogleOAuthRedirectUri(),
        'https://washqueue.online/google-auth-callback.html'
      );
      assert.equal(
        getGoogleOAuthRedirectUri().includes('ngrok'),
        false
      );
    }
  );
});

test('WB19 host-specific redirect stays on washqueue.online', () => {
  withEnv(
    {
      GOOGLE_OAUTH_REDIRECT_URI: undefined,
      GOOGLE_OAUTH_BRIDGE_ORIGIN: undefined,
    },
    () => {
      assert.equal(
        getGoogleOAuthRedirectUriForHost('washqueue.online'),
        'https://washqueue.online/google-auth-callback.html'
      );
      assert.equal(
        getGoogleOAuthRedirectUriForHost('www.washqueue.online'),
        'https://washqueue.online/google-auth-callback.html'
      );
    }
  );
});

test('WB19 google-sign-in.js uses GIS id_token, not ngrok warmup', () => {
  const src = fs.readFileSync(SIGN_IN_JS, 'utf8');
  assert.match(src, /accounts\.google\.com\/gsi\/client/);
  assert.match(src, /google_id_token/);
  assert.match(src, /Authorized JavaScript origins/);
  assert.match(src, /https:\/\/washqueue\.online/);
  assert.doesNotMatch(src, /use_fedcm_for_button:\s*true/);
  assert.doesNotMatch(src, /google-oauth-warmup/);
  assert.doesNotMatch(src, /DEFAULT_BRIDGE_REDIRECT/);
});
