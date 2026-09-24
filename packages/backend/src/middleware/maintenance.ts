
import { Request, Response, NextFunction } from 'express';
import { SystemSettingsService } from '../services/system-settings';

/** Auth routes that must work while maintenance is ON (admin email login, mobile login, OAuth, recovery). */
function isMaintenanceBypassAuthPath(path: string): boolean {
  if (path === '/api/auth/status') return true;
  if (path === '/api/auth/login') return true;
  if (path === '/api/auth/email-login') return true;
  if (path === '/api/auth/google-login') return true;
  if (path === '/api/auth/google-web-config') return true;
  if (path === '/api/auth/google-oauth-exchange') return true;
  if (path === '/api/auth/email-register') return true;
  if (path === '/api/auth/register') return true;
  if (path === '/api/auth/check-email') return true;
  if (path === '/api/auth/verify-email') return true;
  if (path === '/api/auth/resend-verification') return true;
  if (path === '/api/auth/forgot-password') return true;
  if (path === '/api/auth/reset-password') return true;
  if (path === '/api/auth/refresh-token') return true;
  if (path.startsWith('/api/auth/verify-email-link/')) return true;
  if (path.startsWith('/api/auth/reset-password/')) return true;
  return false;
}

const isStaticAsset = (path: string) =>
  /\.(js|mjs|wasm|json|png|jpe?g|gif|webp|ico|svg|ttf|otf|woff2?|map)$/i.test(path);

export const maintenanceMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  // PWA shell + assets must load even when maintenance is on.
  if (req.method === 'GET' && (req.path === '/' || isStaticAsset(req.path))) {
    return next();
  }

  // Allow health check, all public auth flows, and ALL admin API routes always.
  // Admin panel uses POST /api/auth/email-login (not /api/auth/login); that must bypass
  // maintenance so admins can sign in and disable maintenance from the dashboard.
  if (
    req.path === '/health' ||
    isMaintenanceBypassAuthPath(req.path) ||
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
