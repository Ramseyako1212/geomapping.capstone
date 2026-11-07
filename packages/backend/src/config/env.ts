/**
 * Validates required environment variables at startup.
 */

const isProd = process.env.NODE_ENV === 'production';

const REQUIRED_PROD = [
  'JWT_SECRET',
  'REFRESH_SECRET',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_KEY',
] as const;

export function validateEnv(): void {
  const missing: string[] = [];

  if (isProd) {
    for (const key of REQUIRED_PROD) {
      if (!process.env[key]?.trim()) missing.push(key);
    }
    if (missing.length > 0) {
      throw new Error(
        `FATAL: Missing required environment variables in production: ${missing.join(', ')}`
      );
    }
    const jwt = process.env.JWT_SECRET!;
    if (jwt.includes('dev-only') || jwt.length < 32) {
      throw new Error('FATAL: JWT_SECRET must be a strong random string (32+ chars) in production');
    }
  } else {
    if (!process.env.JWT_SECRET || !process.env.REFRESH_SECRET) {
      console.warn(
        '[env] JWT_SECRET / REFRESH_SECRET not set — using insecure dev defaults. Do not use in production.'
      );
    }
  }
}

const LOCAL_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
  'http://localhost:8080',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:3002',
  'http://127.0.0.1:8080',
  'https://matcher-overbook-untwist.ngrok-free.dev',
];

function originFromUrl(value?: string | null): string | null {
  if (!value?.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/** Comma-separated origins, e.g. http://localhost:3000,http://localhost:3002 */
export function getCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS?.trim();
  const configured = raw
    ? raw.split(',').map((o) => o.trim()).filter(Boolean)
    : [...LOCAL_DEV_ORIGINS];

  const extras = [
    originFromUrl(process.env.FRONTEND_URL),
    originFromUrl(process.env.BACKEND_URL),
    originFromUrl(process.env.ADMIN_URL),
    process.env.RENDER_EXTERNAL_URL ? originFromUrl(process.env.RENDER_EXTERNAL_URL) : null,
    process.env.VERCEL_URL ? originFromUrl(process.env.VERCEL_URL.startsWith("http") ? process.env.VERCEL_URL : `https://${process.env.VERCEL_URL}`) : null,
    process.env.FLY_APP_NAME ? `https://${process.env.FLY_APP_NAME}.fly.dev` : null,
  ].filter((value): value is string => !!value);

  return [...new Set([...configured, ...extras])];
}

/** Flutter web dev servers use random localhost ports — allow any localhost origin. */
export function isLocalDevOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
}

function isPrivateIPv4Host(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/** Phone/LAN Flutter web (`flutter run -d web-server --web-hostname 0.0.0.0`). */
export function isPrivateNetworkOrigin(origin: string): boolean {
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]') {
      return true;
    }
    return isPrivateIPv4Host(hostname);
  } catch {
    return false;
  }
}

/** Fly.io / ngrok / local-tunnel hosts that serve the API or dashboards. */
export function isTrustedHostedOrigin(origin: string): boolean {
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    if (hostname === 'fly.dev' || hostname.endsWith('.fly.dev')) return true;
    if (hostname === 'washqueue.online' || hostname.endsWith('.washqueue.online')) return true;
    if (hostname.endsWith('.ngrok-free.dev') || hostname.endsWith('.ngrok.app')) return true;
    if (hostname.endsWith('.trycloudflare.com') || hostname.endsWith('.loca.lt')) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Browser Origin that may call this API. A miss here becomes
 * `ClientException: Failed to fetch` in Flutter web — never throw from CORS.
 */
export function isAllowedCorsOrigin(
  origin: string,
  allowlist: string[] = getCorsOrigins(),
): boolean {
  if (!origin) return true;
  if (allowlist.includes(origin)) return true;
  if (isLocalDevOrigin(origin)) return true;
  if (isPrivateNetworkOrigin(origin)) return true;
  if (isTrustedHostedOrigin(origin)) return true;
  return false;
}

/** Global API rate limit (applied to all /api/* routes in index.ts). */
export function getRateLimitConfig(): { maxRequests: number; windowMs: number } {
  const maxRequests = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '120', 10);
  const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10);
  return {
    maxRequests: Number.isFinite(maxRequests) && maxRequests > 0 ? maxRequests : 120,
    windowMs: Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000,
  };
}

/** Max photo/document upload size enforced on clients (25 MB). */
export const MAX_PHOTO_UPLOAD_BYTES = 25 * 1024 * 1024;

const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '795576483722-kune07tc23bnps6p61d6rivcq1a8fime.apps.googleusercontent.com';

export function getGoogleWebClientId(): string {
  return process.env.GOOGLE_WEB_CLIENT_ID?.trim() || DEFAULT_GOOGLE_WEB_CLIENT_ID;
}

/**
 * Origin used only as a last-resort OAuth redirect (local / explicit env).
 * Production PWA Google sign-in uses GIS id_tokens on washqueue.online.
 */
export function getGoogleOAuthBridgeOrigin(): string {
  const explicit = process.env.GOOGLE_OAUTH_BRIDGE_ORIGIN?.trim();
  if (explicit) return explicit.replace(/\/$/, '');

  if (process.env.NODE_ENV === 'production') {
    return 'https://washqueue.online';
  }

  return `http://localhost:${process.env.PORT?.trim() || '3001'}`;
}

export function getGoogleOAuthRedirectUri(): string {
  const explicit = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  return `${getGoogleOAuthBridgeOrigin()}/google-auth-callback.html`;
}

/** Same-origin callback for the host that served /google-sign-in.html. */
export function getGoogleOAuthRedirectUriForHost(host: string): string {
  const explicit = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (explicit) return explicit;

  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h === '127.0.0.1') {
    return `http://${h}:${process.env.PORT?.trim() || '3001'}/google-auth-callback.html`;
  }
  if (h === 'www.washqueue.online') {
    return 'https://washqueue.online/google-auth-callback.html';
  }
  if (h === 'washqueue.online' || h.endsWith('.washqueue.online')) {
    return `https://${h}/google-auth-callback.html`;
  }
  if (h === 'fly.dev' || h.endsWith('.fly.dev')) {
    return `https://${h}/google-auth-callback.html`;
  }
  return getGoogleOAuthRedirectUri();
}

export function isAllowedGoogleRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.pathname !== '/google-auth-callback.html') return false;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (host === 'washqueue.online' || host.endsWith('.washqueue.online')) return true;
    if (host === 'fly.dev' || host.endsWith('.fly.dev')) return true;
    return false;
  } catch {
    return false;
  }
}
