export const FLY_API_URL = 'https://washqueue-api.fly.dev/api';

export function getApiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === 'production') return FLY_API_URL;
  return 'http://localhost:3001/api';
}

export const API_URL = getApiBaseUrl();
