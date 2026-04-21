/**
 * Hash a password using bcrypt
 */
export declare function hashPassword(password: string): Promise<string>;
/**
 * Verify a password against a hash
 */
export declare function verifyPassword(password: string, hash: string): Promise<boolean>;
/**
 * Generate a JWT token
 */
export declare function generateToken(payload: Record<string, any>): string;
/**
 * Verify and decode a JWT token
 */
export declare function verifyToken(token: string): Record<string, any> | null;
/**
 * Generate email verification token (short-lived, 24 hours)
 */
export declare function generateVerificationToken(email: string): string;
/**
 * Verify email verification token
 */
export declare function verifyVerificationToken(token: string): {
    email: string;
} | null;
