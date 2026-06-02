import { Request, Response, NextFunction } from 'express';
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
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    // Extract token from Authorization header (Bearer token) or cookies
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

    // Attach user info to request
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
      message: process.env.NODE_ENV === 'development' ? error.message : undefined 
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

    if (!allowedRoles.includes(req.user.role)) {
      void AuditService.logSecurityEvent(
        req.user.user_id,
        'ROLE_ACCESS_DENIED',
        { path: req.path, required: allowedRoles, actual: req.user.role },
        'warning'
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
