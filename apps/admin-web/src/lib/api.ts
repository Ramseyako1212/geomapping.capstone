const DEFAULT_REMOTE_API_URL = 'https://geomapping-capstone.onrender.com/api';

function isRenderHost(host: string): boolean {
  return host === 'onrender.com' || host.endsWith('.onrender.com');
}

function isVercelHost(host: string): boolean {
  return host === 'vercel.app' || host.endsWith('.vercel.app');
}

function isLocalHost(host: string): boolean {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1'
  );
}

function isLocalUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('localhost') ||
    lower.includes('127.0.0.1') ||
    lower.includes('0.0.0.0')
  );
}

function getConfiguredRemoteApiUrl(): string | null {
  const envUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!envUrl || isLocalUrl(envUrl)) return null;
  return envUrl.replace(/\/$/, '');
}

/**
 * Resolve API base for admin-web.
 * - localhost:3000 (Next) → localhost:3001/api
 * - Vercel / Render / custom domain deployment → same-origin `/api` (rewritten by Next.js to backend)
 */
export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const { protocol, hostname, port, origin } = window.location;
    const host = hostname.toLowerCase();

    if (host.includes('ngrok') || port === '3001') {
      return `${origin}/api`;
    }

    if (isVercelHost(host) || isRenderHost(host) || !isLocalHost(host)) {
      return `${origin}/api`;
    }

    if (port === '3000') {
      return `${protocol}//${hostname}:3001/api`;
    }
  }

  return getConfiguredRemoteApiUrl() || DEFAULT_REMOTE_API_URL;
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
