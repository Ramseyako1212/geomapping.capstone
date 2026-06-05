const DEFAULT_API_URL = 'http://localhost:3001/api';

export function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/$/, '');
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
