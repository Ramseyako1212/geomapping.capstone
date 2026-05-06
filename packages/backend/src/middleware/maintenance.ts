
import { Request, Response, NextFunction } from 'express';
import { SystemSettingsService } from '../services/system-settings';

export const maintenanceMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  // Allow health check, admin login, and ALL admin panel routes always
  // Admins need to be able to access the dashboard to TURN OFF maintenance mode
  if (
    req.path === '/health' || 
    req.path === '/api/auth/login' || 
    req.path === '/api/auth/status' || 
    req.path.includes('/auth/admin') || 
    req.path.startsWith('/api/admin')
  ) {
    return next();
  }

  // Check if it's an admin request (we allow admins to bypass maintenance to fix things)
  // This assumes your auth middleware has already run or will run. 
  // Since we want to block BEFORE heavy logic, we might need to check the token here if we want to allow admins.
  
  const status = await SystemSettingsService.getMaintenanceStatus();

  if (status.enabled) {
    console.log(`🛡️ [Maintenance] System is LOCKED. Checking bypass for path: ${req.path}`);
    // If it's an admin, we might want to allow them.
    // For now, let's just block everyone except if they have an admin role in their token.
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      // In a real app, you'd decode the JWT here. 
      // For simplicity in this middleware, let's assume if it's a request to /api/admin, we'll let it through 
      // and let the actual admin routes handle the security.
      if (req.path.startsWith('/api/admin')) {
        return next();
      }
    }

    // Prevent caching of the maintenance state
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    return res.status(503).json({
      error: 'Maintenance Mode',
      message: status.message,
      maintenance: true
    });
  }

  next();
};
