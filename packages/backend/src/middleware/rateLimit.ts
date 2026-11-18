import { Request, Response, NextFunction } from 'express';
import { AuditService } from '../services/audit';
import { getRateLimitConfig } from '../config/env';

interface RateLimitStore {
  [key: string]: {
    count: number;
    resetTime: number;
  };
}

/**
 * Simple in-memory rate limiter
 * For production, use Redis instead of memory to sync across nodes
 */
class RateLimiter {
  private store: RateLimitStore = {};
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    if (process.env.NODE_ENV === 'production') {
      console.warn('WARNING: RateLimiter is using in-memory storage. In a clustered/serverless production environment, rate limits will not be synchronized across instances. Consider using Redis.');
    }
    // Cleanup expired entries every minute
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 60000);
  }

  /**
   * Check if request would exceed rate limit (does not increment).
   */
  wouldBeRateLimited(
    key: string,
    maxRequests: number,
    windowMs: number
  ): boolean {
    const now = Date.now();
    const record = this.store[key];
    if (!record) return false;
    if (now > record.resetTime) return false;
    return record.count >= maxRequests;
  }

  /**
   * Record a failed attempt against the rate limit window.
   */
  recordAttempt(key: string, windowMs: number): void {
    const now = Date.now();
    if (!this.store[key] || now > this.store[key].resetTime) {
      this.store[key] = {
        count: 1,
        resetTime: now + windowMs,
      };
      return;
    }
    this.store[key].count++;
  }

  /**
   * Check if request exceeds rate limit
   */
  isRateLimited(
    key: string,
    maxRequests: number,
    windowMs: number
  ): boolean {
    const now = Date.now();

    if (!this.store[key]) {
      this.store[key] = {
        count: 1,
        resetTime: now + windowMs,
      };
      return false;
    }

    const record = this.store[key];

    // Reset if window has passed
    if (now > record.resetTime) {
      record.count = 1;
      record.resetTime = now + windowMs;
      return false;
    }

    // Increment and check limit
    record.count++;
    return record.count > maxRequests;
  }

  /**
   * Get remaining requests
   */
  getRemaining(key: string, maxRequests: number): number {
    const record = this.store[key];
    if (!record) return maxRequests;
    return Math.max(0, maxRequests - record.count);
  }

  /**
   * Get reset time
   */
  getResetTime(key: string): number | null {
    const record = this.store[key];
    if (!record) return null;
    return record.resetTime;
  }

  /**
   * Clear a specific key
   */
  clear(key: string): void {
    delete this.store[key];
  }

  /** Wipe all counters (used after deploy during capstone testing). */
  clearAll(): void {
    this.store = {};
  }

  /**
   * Cleanup expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    for (const key in this.store) {
      if (this.store[key].resetTime < now) {
        delete this.store[key];
      }
    }
  }

  /**
   * Destroy the cleanup interval
   */
  destroy(): void {
    clearInterval(this.cleanupInterval);
  }
}

// Create global rate limiters
const loginLimiter = new RateLimiter();
const registerLimiter = new RateLimiter();
const passwordResetLimiter = new RateLimiter();
const emailCheckLimiter = new RateLimiter();
const googleLoginLimiter = new RateLimiter();
const apiLimiter = new RateLimiter();

/**
 * Get client IP address from request
 */
function getClientIp(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    (req.socket.remoteAddress as string) ||
    'unknown'
  );
}

/** Capstone testing: auth rate limits are hard-disabled. Set AUTH_RATE_LIMIT_ENABLED=true to re-enable. */
export function isAuthRateLimitDisabled(): boolean {
  if (process.env.AUTH_RATE_LIMIT_ENABLED?.trim().toLowerCase() === 'true') {
    return false;
  }
  return true;
}

export function resetAuthRateLimitStores(): void {
  loginLimiter.clearAll();
  registerLimiter.clearAll();
  passwordResetLimiter.clearAll();
  emailCheckLimiter.clearAll();
  googleLoginLimiter.clearAll();
}

/**
 * Middleware: Rate limit login attempts
 * Counts failed attempts only (successful login does not consume quota).
 */
export function rateLimitLogin(req: Request, res: Response, next: NextFunction) {
  if (isAuthRateLimitDisabled()) {
    return next();
  }

  const ip = getClientIp(req);
  const windowMs = Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000);
  const maxAttempts = Number(process.env.LOGIN_RATE_LIMIT_MAX || 100);
  const key = `login:ip:${ip}`;

  if (loginLimiter.wouldBeRateLimited(key, maxAttempts, windowMs)) {
    const resetTime = loginLimiter.getResetTime(key);
    const retryAfter = resetTime ? Math.ceil((resetTime - Date.now()) / 1000) : 900;
    const retryMinutes = Math.max(1, Math.ceil(retryAfter / 60));

    void AuditService.logSecurityEvent(
      'anonymous',
      'RATE_LIMIT_LOGIN',
      { ip, retryAfter },
      'warning'
    );

    return res.status(429).json({
      error: `Too many failed login attempts. Please try again in about ${retryMinutes} minute(s).`,
      message: `Too many failed login attempts. Please try again in about ${retryMinutes} minute(s).`,
      retryAfter,
    });
  }

  res.locals.loginRateLimitKeys = [{ key, windowMs }];
  next();
}

/** Call when a login attempt fails (wrong password, unknown email, etc.). */
export function recordLoginRateLimitFailure(res: Response): void {
  if (isAuthRateLimitDisabled()) return;
  const keys = res.locals.loginRateLimitKeys as
    | Array<{ key: string; windowMs: number }>
    | undefined;
  if (!keys) return;
  for (const { key, windowMs } of keys) {
    loginLimiter.recordAttempt(key, windowMs);
  }
}

/**
 * Global API rate limit — all /api/* routes (see index.ts).
 * Configure with RATE_LIMIT_MAX_REQUESTS and RATE_LIMIT_WINDOW_MS in .env.
 */
export function rateLimitApi(req: Request, res: Response, next: NextFunction) {
  // Session validation on every admin page load — do not count toward the global cap.
  if (req.method === 'GET' && (req.path === '/api/auth/me' || req.path.endsWith('/auth/me'))) {
    return next();
  }

  // Auth login/register have dedicated limits — avoid double-throttling testers.
  const authPostPaths = new Set([
    '/auth/login',
    '/auth/register',
    '/auth/email-login',
    '/auth/email-register',
  ]);
  if (req.method === 'POST' && authPostPaths.has(req.path)) {
    return next();
  }

  if (isAuthRateLimitDisabled()) {
    return next();
  }

  const ip = getClientIp(req);
  const { maxRequests, windowMs } = getRateLimitConfig();

  if (apiLimiter.isRateLimited(ip, maxRequests, windowMs)) {
    const resetTime = apiLimiter.getResetTime(ip);
    const retryAfter = resetTime ? Math.ceil((resetTime - Date.now()) / 1000) : 60;

    void AuditService.logSecurityEvent(
      'anonymous',
      'RATE_LIMIT_API',
      { ip, path: req.path, retryAfter },
      'warning'
    );

    return res.status(429).json({
      error: 'Too many requests. Please slow down.',
      retryAfter,
    });
  }

  res.set({
    'X-RateLimit-Limit': String(maxRequests),
    'X-RateLimit-Remaining': String(apiLimiter.getRemaining(ip, maxRequests)),
  });

  next();
}

/**
 * Middleware: Rate limit registration attempts
 * Counts failed attempts only (successful sign-up does not consume quota).
 */
export function rateLimitRegister(req: Request, res: Response, next: NextFunction) {
  if (isAuthRateLimitDisabled()) {
    return next();
  }

  const ip = getClientIp(req);
  const email = String(req.body?.email || '').toLowerCase().trim();
  const windowMs = 60 * 60 * 1000; // 1 hour
  const ipMax = Number(process.env.REGISTER_RATE_LIMIT_IP_MAX || 20);
  const emailMax = Number(process.env.REGISTER_RATE_LIMIT_EMAIL_MAX || 8);

  const keys: Array<{ key: string; max: number; windowMs: number }> = [
    { key: `register:ip:${ip}`, max: ipMax, windowMs },
  ];
  if (email) {
    keys.push({ key: `register:email:${email}`, max: emailMax, windowMs });
  }

  for (const entry of keys) {
    if (registerLimiter.wouldBeRateLimited(entry.key, entry.max, entry.windowMs)) {
      const resetTime = registerLimiter.getResetTime(entry.key);
      const retryAfter = resetTime ? Math.ceil((resetTime - Date.now()) / 1000) : 3600;
      const retryMinutes = Math.max(1, Math.ceil(retryAfter / 60));

      return res.status(429).json({
        error: `Too many registration attempts. Please try again in about ${retryMinutes} minute(s).`,
        message: `Too many registration attempts. Please try again in about ${retryMinutes} minute(s).`,
        retryAfter,
      });
    }
  }

  res.locals.registerRateLimitKeys = keys;
  next();
}

/** Call when a registration attempt fails validation or persistence. */
export function recordRegisterRateLimitFailure(res: Response): void {
  const keys = res.locals.registerRateLimitKeys as
    | Array<{ key: string; windowMs: number }>
    | undefined;
  if (!keys) return;
  for (const { key, windowMs } of keys) {
    registerLimiter.recordAttempt(key, windowMs);
  }
}

/**
 * Middleware: Rate limit password reset requests
 * 10 attempts per hour per email/user
 */
export function rateLimitPasswordReset(req: Request, res: Response, next: NextFunction) {
  const email = (req.body.email || '').toLowerCase().trim();
  const maxAttempts = Number(process.env.PASSWORD_RESET_RATE_LIMIT_MAX || 10);
  const windowMs = 60 * 60 * 1000; // 1 hour

  // Use email as the key if available, otherwise use IP
  const key = email || getClientIp(req);

  if (passwordResetLimiter.isRateLimited(key, maxAttempts, windowMs)) {
    const resetTime = passwordResetLimiter.getResetTime(key);
    const retryAfter = resetTime ? Math.ceil((resetTime - Date.now()) / 1000) : 3600;

    return res.status(429).json({
      error: `Too many password reset requests. Please try again in ${retryAfter} seconds.`,
      retryAfter,
    });
  }

  res.set({
    'X-RateLimit-Limit': String(maxAttempts),
    'X-RateLimit-Remaining': String(passwordResetLimiter.getRemaining(key, maxAttempts)),
  });

  next();
}

/**
 * Middleware: Rate limit email checks
 * 10 attempts per minute per IP
 */
export function rateLimitEmailCheck(req: Request, res: Response, next: NextFunction) {
  const ip = getClientIp(req);
  const maxAttempts = 10;
  const windowMs = 60 * 1000; // 1 minute

  if (emailCheckLimiter.isRateLimited(ip, maxAttempts, windowMs)) {
    const resetTime = emailCheckLimiter.getResetTime(ip);
    const retryAfter = resetTime ? Math.ceil((resetTime - Date.now()) / 1000) : 60;

    return res.status(429).json({
      error: `Too many email checks. Please try again in ${retryAfter} seconds.`,
      retryAfter,
    });
  }

  res.set({
    'X-RateLimit-Limit': String(maxAttempts),
    'X-RateLimit-Remaining': String(emailCheckLimiter.getRemaining(ip, maxAttempts)),
  });

  next();
}

/**
 * Middleware: Rate limit Google login attempts
 * 10 attempts per minute per IP
 */
export function rateLimitGoogleLogin(req: Request, res: Response, next: NextFunction) {
  if (isAuthRateLimitDisabled()) {
    return next();
  }

  const ip = getClientIp(req);
  const maxAttempts = 10;
  const windowMs = 60 * 1000; // 1 minute

  if (googleLoginLimiter.isRateLimited(ip, maxAttempts, windowMs)) {
    const resetTime = googleLoginLimiter.getResetTime(ip);
    const retryAfter = resetTime ? Math.ceil((resetTime - Date.now()) / 1000) : 60;

    return res.status(429).json({
      error: `Too many login attempts. Please try again in ${retryAfter} seconds.`,
      retryAfter,
    });
  }

  res.set({
    'X-RateLimit-Limit': String(maxAttempts),
    'X-RateLimit-Remaining': String(googleLoginLimiter.getRemaining(ip, maxAttempts)),
  });

  next();
}

/**
 * Cleanup function to clear all rate limiters
 * Call this when shutting down the server
 */
export function cleanupRateLimiters(): void {
  loginLimiter.destroy();
  registerLimiter.destroy();
  passwordResetLimiter.destroy();
  emailCheckLimiter.destroy();
  googleLoginLimiter.destroy();
  apiLimiter.destroy();
}
