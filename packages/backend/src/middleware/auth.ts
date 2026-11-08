import { Request, Response, NextFunction } from 'express';
import supabase from '../config/supabase';
import { verifyToken } from '../utils/auth';
import { AuditService } from '../services/audit';

declare global {
  namespace Express {
    interface Request {
      user?: {
        user_id: string;
        email: string;
        role: 'customer' | 'owner' | 'admin';
      };
    }
  }
}

/**
 * Middleware to verify JWT token from Authorization header or cookies
 */
export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const token =
      req.headers.authorization?.replace('Bearer ', '') ||
      (req.cookies && req.cookies.auth_token);

    if (!token) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('is_active')
      .eq('user_id', decoded.user_id)
      .maybeSingle();

    if (userErr) {
      console.error('[Auth Middleware] is_active lookup failed:', userErr.message);
      return res.status(500).json({ error: 'Authentication check failed' });
    }

    if (!userRow?.is_active) {
      return res.status(403).json({
        error: 'Account suspended',
        message: 'Your account has been suspended. Contact support or sign in again after reactivation.',
        accountSuspended: true,
      });
    }

    req.user = {
      user_id: decoded.user_id,
      email: decoded.email,
      role: decoded.role,
    };

    next();
  } catch (error: any) {
    console.error('[Auth Middleware] Authentication error:', error.message || error);
    return res.status(401).json({
      error: 'Unauthorized',
      message: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
}

/**
 * Middleware to check if user has a specific role
 */
export function roleMiddleware(allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (req.user.role === 'admin' || allowedRoles.includes(req.user.role)) {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      void AuditService.logSecurityEvent(
        req.user.user_id,
        'ROLE_ACCESS_DENIED',
        {
          path: req.path,
          route: req.originalUrl || req.path,
          method: req.method,
          required: allowedRoles,
          actual: req.user.role,
        },
        'warning',
        req.user.role,
      );
      return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }

    next();
  };
}

/**
 * Middleware to handle errors
 */
export function errorHandler(
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
) {
  console.error('Error:', error);
  res.status(error.statusCode || 500).json({
    error: error.message || 'Internal server error',
  });
}
