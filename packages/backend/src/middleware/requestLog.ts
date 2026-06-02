import { Request, Response, NextFunction } from 'express';

const SENSITIVE_KEYS = new Set([
  'password',
  'new_password',
  'old_password',
  'confirm_password',
  'token',
  'refresh_token',
  'access_token',
  'id_token',
  'authorization',
]);

function redactBody(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : v;
  }
  return out;
}

/** Safe request logging — never logs passwords or tokens. */
export function safeRequestLog(req: Request, _res: Response, next: NextFunction): void {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.url}`);
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    if (req.body && Object.keys(req.body).length > 0) {
      const safe = redactBody(req.body);
      const bodyStr = JSON.stringify(safe);
      if (bodyStr.length < 400) {
        console.log('Body:', bodyStr);
      } else {
        console.log('Body: (large payload, redacted fields applied)');
      }
    }
  }
  next();
}
