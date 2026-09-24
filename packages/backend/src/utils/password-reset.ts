/**
 * Password-reset email links and token helpers.
 * PWA (owners + customers) lives at https://washqueue.online with Flutter hash routes.
 */

const DEFAULT_PUBLIC_ORIGIN = 'https://washqueue.online';

export function isMissingRelationError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  const message = String(error?.message || '');
  return (
    error?.code === 'PGRST205' ||
    /schema cache/i.test(message) ||
    /could not find the table/i.test(message) ||
    /does not exist/i.test(message)
  );
}

function tryOrigin(raw?: string | null): URL | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function isPrivateOrLocalHost(host: string): boolean {
  const hostname = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '0.0.0.0'
  ) {
    return true;
  }
  const parts = hostname.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function isUntrustedResetRedirectHost(host: string, production: boolean): boolean {
  if (!production) return false;
  const hostname = host.toLowerCase();
  if (isPrivateOrLocalHost(hostname)) return true;
  if (
    hostname.includes('ngrok') ||
    hostname.endsWith('.ngrok-free.dev') ||
    hostname.endsWith('.ngrok.app')
  ) {
    return true;
  }
  return false;
}

export function isPwaResetHost(host: string): boolean {
  const hostname = host.toLowerCase();
  if (hostname === 'washqueue.online' || hostname.endsWith('.washqueue.online')) return true;
  if (hostname === 'washqueue-api.fly.dev') return true;
  return false;
}

export function resolvePasswordResetOrigin(options: {
  redirectBase?: string | null;
  frontendUrl?: string | null;
  adminUrl?: string | null;
  app?: string | null;
  production?: boolean;
}): string {
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const appTarget = String(options.app || '').toLowerCase().trim();
  const defaultAdmin = 'https://washqueue-admin.fly.dev';

  const candidates =
    appTarget === 'admin'
      ? [options.redirectBase, options.adminUrl, defaultAdmin, options.frontendUrl, DEFAULT_PUBLIC_ORIGIN]
      : [options.redirectBase, options.frontendUrl, DEFAULT_PUBLIC_ORIGIN];

  for (const candidate of candidates) {
    const parsed = tryOrigin(candidate);
    if (!parsed) continue;
    if (isUntrustedResetRedirectHost(parsed.hostname, production)) continue;
    // Admin resets must not land on the customer PWA host.
    if (appTarget === 'admin' && isPwaResetHost(parsed.hostname) && !parsed.hostname.includes('admin')) {
      continue;
    }
    return parsed.origin;
  }
  return appTarget === 'admin' ? defaultAdmin : DEFAULT_PUBLIC_ORIGIN;
}

export function passwordResetPath(origin: string, app?: string | null): string {
  const host = tryOrigin(origin)?.hostname?.toLowerCase() || '';
  const appTarget = String(app || '').toLowerCase().trim();

  if (appTarget === 'admin' || host.includes('admin')) {
    return '/reset-password';
  }
  if (appTarget === 'owner' && host.includes('owner') && !isPwaResetHost(host)) {
    return '/reset-password';
  }
  return '/#/reset-password';
}

export function pwaPasswordResetRedirect(pathname: string, token?: string | null): string {
  if (pathname === '/forgot-password') return '/#/forgot-password';
  const q = token ? `?token=${encodeURIComponent(token)}` : '';
  return `/#/reset-password${q}`;
}

export function buildPasswordResetLink(options: {
  token: string;
  app?: string | null;
  redirectBase?: string | null;
  frontendUrl?: string | null;
  adminUrl?: string | null;
  production?: boolean;
}): string {
  const origin = resolvePasswordResetOrigin(options);
  const path = passwordResetPath(origin, options.app);
  return `${origin}${path}?token=${encodeURIComponent(options.token)}`;
}
