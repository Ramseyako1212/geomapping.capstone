/** Sync auth session to cookies so Next.js middleware can read them. */
export function syncSessionCookies(
  token: string | null,
  user: Record<string, unknown> | null
): void {
  if (typeof document === 'undefined') return;

  const secure = window.location.protocol === 'https:';
  const base = `path=/; SameSite=Lax${secure ? '; Secure' : ''}`;
  const maxAge = 7 * 24 * 60 * 60;

  if (token) {
    document.cookie = `auth_token=${encodeURIComponent(token)}; ${base}; max-age=${maxAge}`;
  } else {
    document.cookie = `auth_token=; path=/; max-age=0`;
  }

  if (user) {
    document.cookie = `user=${encodeURIComponent(JSON.stringify(user))}; ${base}; max-age=${maxAge}`;
  } else {
    document.cookie = `user=; path=/; max-age=0`;
  }
}

export function clearSessionCookies(): void {
  syncSessionCookies(null, null);
}
