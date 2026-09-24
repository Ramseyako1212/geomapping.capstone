const FLY_API_URL = 'https://washqueue-api.fly.dev/api';

function isFlyHost(host: string): boolean {
  return host === 'fly.dev' || host.endsWith('.fly.dev');
}

/**
 * Resolve API base for admin-web.
 * - localhost:3000 (Next) → localhost:3001/api
 * - API host (PWA / same Fly app) → {origin}/api
 * - Admin Fly app → washqueue-api.fly.dev/api
 */
export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const { protocol, hostname, port, origin } = window.location;
    const host = hostname.toLowerCase();

    if (host.includes('ngrok') || port === '3001') {
      return `${origin}/api`;
    }

    if (isFlyHost(host)) {
      if (host.startsWith('washqueue-api.') || host === 'washqueue-api.fly.dev') {
        return `${origin}/api`;
      }
      return FLY_API_URL;
    }

    if (port === '3000' || port === '3002') {
      return `${protocol}//${hostname}:3001/api`;
    }
  }

  return (process.env.NEXT_PUBLIC_API_URL || FLY_API_URL).replace(/\/$/, '');
}

/** Full URL for an API path, e.g. `/admin/users`. */
export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}

export function apiHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  if (getApiBaseUrl().includes('ngrok')) {
    headers.set('ngrok-skip-browser-warning', 'true');
  }
  return headers;
}

/** Browser fetch to the backend API (adds ngrok header when needed). */
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = apiHeaders(init.headers);
  return fetch(apiUrl(path), { ...init, headers });
}

/** Parse JSON safely; throws a clear error if the server returned HTML/empty. */
export async function readApiJson<T = any>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    throw new Error(
      response.ok
        ? 'Empty response from server'
        : `Login failed (${response.status}). Empty response from server.`
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `Server returned a non-JSON response (${response.status}). Check that the API is running.`
    );
  }
}
