"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authMiddleware = authMiddleware;
exports.roleMiddleware = roleMiddleware;
exports.errorHandler = errorHandler;
const auth_1 = require("../utils/auth");
/**
 * Middleware to verify JWT token from Authorization header or cookies
 */
function authMiddleware(req, res, next) {
    try {
        // Extract token from Authorization header (Bearer token) or cookies
        const token = req.headers.authorization?.replace('Bearer ', '') ||
            (req.cookies && req.cookies.auth_token);
        if (!token) {
            return res.status(401).json({ error: 'No token provided' });
        }
        const decoded = (0, auth_1.verifyToken)(token);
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
    }
    catch (error) {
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
function roleMiddleware(allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!allowedRoles.includes(req.user.role)) {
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