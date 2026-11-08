"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authMiddleware = authMiddleware;
exports.roleMiddleware = roleMiddleware;
exports.errorHandler = errorHandler;
const supabase_1 = __importDefault(require("../config/supabase"));
const auth_1 = require("../utils/auth");
const audit_1 = require("../services/audit");
/**
 * Middleware to verify JWT token from Authorization header or cookies
 */
async function authMiddleware(req, res, next) {
    try {
        const token = req.headers.authorization?.replace('Bearer ', '') ||
            (req.cookies && req.cookies.auth_token);
        if (!token) {
            return res.status(401).json({ error: 'No token provided' });
        }
        const decoded = (0, auth_1.verifyToken)(token);
        if (!decoded) {
            return res.status(401).json({ error: 'Invalid or expired token' });
        }
        const { data: userRow, error: userErr } = await supabase_1.default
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
    }
    catch (error) {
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
function roleMiddleware(allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (req.user.role === 'admin' || allowedRoles.includes(req.user.role)) {
            return next();
        }
        if (!allowedRoles.includes(req.user.role)) {
            void audit_1.AuditService.logSecurityEvent(req.user.user_id, 'ROLE_ACCESS_DENIED', {
                path: req.path,
                route: req.originalUrl || req.path,
                method: req.method,
                required: allowedRoles,
                actual: req.user.role,
            }, 'warning', req.user.role);
            return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
        }
        next();
    };
}
/**
 * Middleware to handle errors
 */
function errorHandler(error, req, res, next) {
    console.error('Error:', error);
    res.status(error.statusCode || 500).json({
        error: error.message || 'Internal server error',
    });
}
//# sourceMappingURL=auth.js.map