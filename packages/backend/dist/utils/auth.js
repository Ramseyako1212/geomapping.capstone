"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashPassword = hashPassword;
exports.verifyPassword = verifyPassword;
exports.generateToken = generateToken;
exports.verifyToken = verifyToken;
exports.generateRefreshToken = generateRefreshToken;
exports.verifyRefreshToken = verifyRefreshToken;
exports.validateEmail = validateEmail;
exports.validatePassword = validatePassword;
exports.generateVerificationToken = generateVerificationToken;
exports.generateOtpCode = generateOtpCode;
exports.verifyVerificationToken = verifyVerificationToken;
exports.passwordHashFingerprint = passwordHashFingerprint;
exports.generateResetToken = generateResetToken;
exports.verifyResetToken = verifyResetToken;
const bcrypt_1 = __importDefault(require("bcrypt"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const _raw_jwt = process.env.JWT_SECRET;
const _raw_refresh = process.env.REFRESH_SECRET;
if (!_raw_jwt || !_raw_refresh) {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('FATAL: JWT_SECRET or REFRESH_SECRET not set in environment!');
    }
}
const JWT_SECRET = _raw_jwt || 'dev-only-insecure-secret';
const REFRESH_SECRET = _raw_refresh || 'dev-only-insecure-refresh';
const JWT_EXPIRY = '7d';
const REFRESH_EXPIRY = '30d';
/**
 * Hash a password using bcrypt
 */
async function hashPassword(password) {
    const saltRounds = 10;
    return bcrypt_1.default.hash(password, saltRounds);
}
/**
 * Verify a password against a hash
 */
async function verifyPassword(password, hash) {
    return bcrypt_1.default.compare(password, hash);
}
/**
 * Generate a JWT token (short-lived, 7 days)
 */
function generateToken(payload) {
    return jsonwebtoken_1.default.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}
/**
 * Verify and decode a JWT token
 */
function verifyToken(token) {
    try {
        return jsonwebtoken_1.default.verify(token, JWT_SECRET);
    }
    catch (error) {
        return null;
    }
}
/**
 * Generate a refresh token (30 days)
 */
function generateRefreshToken(payload) {
    return jsonwebtoken_1.default.sign(payload, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRY });
}
/**
 * Verify and decode a refresh token
 */
function verifyRefreshToken(token) {
    try {
        return jsonwebtoken_1.default.verify(token, REFRESH_SECRET);
    }
    catch (error) {
        return null;
    }
}
/**
 * Validate email format
 */
function validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.length <= 254;
}
/**
 * Validate password strength
 * Requirements: Min 8 chars, 1 uppercase, 1 number
 */
function validatePassword(password) {
    if (password.length < 8) {
        return { valid: false, error: 'Password must be at least 8 characters' };
    }
    if (!/[A-Z]/.test(password)) {
        return { valid: false, error: 'Password must contain at least one uppercase letter' };
    }
    if (!/[0-9]/.test(password)) {
        return { valid: false, error: 'Password must contain at least one number' };
    }
    return { valid: true };
}
/**
 * Generate email verification token (random 6-digit OTP code)
 */
function generateVerificationToken(_email) {
    return Math.floor(100000 + Math.random() * 900000).toString();
}
/**
 * Generate 6-digit numeric OTP code
 */
function generateOtpCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}
/**
 * Verify email verification token
 */
function verifyVerificationToken(token) {
    try {
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        if (decoded.type === 'email_verification') {
            return { email: decoded.email };
        }
        return null;
    }
    catch (error) {
        return null;
    }
}
/** Short fingerprint so a used reset JWT dies after the password changes. */
function passwordHashFingerprint(hash) {
    const value = String(hash || '');
    if (value.length <= 12)
        return value;
    return value.slice(-12);
}
/**
 * Generate password reset token
 */
function generateResetToken(email, extra = {}) {
    return jsonwebtoken_1.default.sign({
        email,
        type: 'password_reset',
        timestamp: Date.now(),
        ...(extra.userId ? { userId: extra.userId } : {}),
        ...(extra.pwdFp ? { pwdFp: extra.pwdFp } : {}),
    }, JWT_SECRET, { expiresIn: '1h' });
}
/**
 * Verify password reset token
 */
function verifyResetToken(token) {
    try {
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        if (decoded.type === 'password_reset' && typeof decoded.email === 'string') {
            return {
                email: decoded.email,
                userId: typeof decoded.userId === 'string' ? decoded.userId : undefined,
                pwdFp: typeof decoded.pwdFp === 'string' ? decoded.pwdFp : undefined,
            };
        }
        return null;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=auth.js.map