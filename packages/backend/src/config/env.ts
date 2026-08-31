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

/** Comma-separated origins, e.g. http://localhost:3000,http://localhost:3002 */
export function getCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (raw) {
    return raw.split(',').map((o) => o.trim()).filter(Boolean);
  }
  // Production Render: still allow localhost for Flutter web dev (`flutter run -d chrome`).
  return LOCAL_DEV_ORIGINS;
}

/** Flutter web dev servers use random localhost ports — allow any localhost origin. */
export function isLocalDevOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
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
