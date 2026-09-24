"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importStar(require("express"));
const crypto_1 = require("crypto");
const supabase_1 = __importDefault(require("../config/supabase"));
const env_1 = require("../config/env");
const auth_1 = require("../utils/auth");
const auth_2 = require("../middleware/auth");
const rateLimit_1 = require("../middleware/rateLimit");
const system_settings_1 = require("../services/system-settings");
const google_auth_library_1 = require("google-auth-library");
const email_1 = require("../config/email");
const validation_1 = require("../middleware/validation");
const schemas_1 = require("../validators/schemas");
const audit_1 = require("../services/audit");
const phone_1 = require("../utils/phone");
const image_storage_1 = require("../utils/image-storage");
const router = (0, express_1.Router)();
const profilePhotoUploadParser = express_1.default.json({ limit: '28mb' });
const clientIp = (req) => (req.headers['x-forwarded-for']?.toString().split(',')[0] || req.socket.remoteAddress || '').trim() || undefined;
// Initialize Google OAuth Client (Android / server default)
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() || '';
/** Web OAuth client — must match Flutter PWA `index.html` + redirect flow */
const GOOGLE_WEB_CLIENT_ID = process.env.GOOGLE_WEB_CLIENT_ID?.trim() ||
    '795576483722-kune07tc23bnps6p61d6rivcq1a8fime.apps.googleusercontent.com';
const oauthClient = new google_auth_library_1.OAuth2Client(GOOGLE_CLIENT_ID);
/** Maps Supabase user insert failures to client-friendly API errors. */
function respondUserInsertError(res, insertError) {
    (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
    if (insertError.code === '23505') {
        return res.status(409).json({ message: 'Email already registered' });
    }
    const detail = String(insertError.message || '');
    if (detail.includes('auth_check')) {
        return res.status(503).json({
            message: 'Email sign-up is not enabled on the database yet. Please use Google Sign-In or ask an admin to run the auth_check migration.',
            error: 'auth_check',
        });
    }
    return null;
}
async function findEmailVerificationToken(token) {
    const trimmed = token.trim();
    const { data, error } = await supabase_1.default
        .from('email_verification_tokens')
        .select('*')
        .eq('token', trimmed)
        .maybeSingle();
    if (error && error.code !== 'PGRST116') {
        throw error;
    }
    return data;
}
async function completeEmailVerification(tokenRecord) {
    if (new Date(tokenRecord.expires_at) < new Date()) {
        return { ok: false, status: 400, error: 'Verification token has expired' };
    }
    if (tokenRecord.verified_at) {
        return { ok: true, alreadyVerified: true };
    }
    const { error: updateError } = await supabase_1.default
        .from('users')
        .update({ is_email_verified: true })
        .eq('user_id', tokenRecord.user_id);
    if (updateError)
        throw updateError;
    const { error: tokenUpdateError } = await supabase_1.default
        .from('email_verification_tokens')
        .update({ verified_at: new Date().toISOString() })
        .eq('verification_token_id', tokenRecord.verification_token_id);
    if (tokenUpdateError) {
        console.warn('Failed to mark token as used:', tokenUpdateError);
    }
    return { ok: true, alreadyVerified: false };
}
async function getLinkedProfiles(userId) {
    const [{ data: customer }, { data: owner }] = await Promise.all([
        supabase_1.default.from('customer_profile').select('user_id').eq('user_id', userId).maybeSingle(),
        supabase_1.default.from('owner_profile').select('user_id').eq('user_id', userId).maybeSingle(),
    ]);
    return {
        has_customer: !!customer,
        has_owner: !!owner,
    };
}
function deriveClearance(linked) {
    if (linked.has_customer && linked.has_owner)
        return 'owner/customer';
    if (linked.has_owner)
        return 'owner';
    if (linked.has_customer)
        return 'customer';
    return 'none';
}
/** Ensure customer_profile / owner_profile exists for the given role. */
async function ensureRoleProfile(userId, email, role) {
    const displayName = email.split('@')[0];
    let needsProfileSetup = false;
    if (role === 'customer') {
        const { data: profile } = await supabase_1.default
            .from('customer_profile')
            .select('user_id')
            .eq('user_id', userId)
            .maybeSingle();
        if (!profile) {
            needsProfileSetup = true;
            await supabase_1.default.from('customer_profile').insert({
                user_id: userId,
                full_name: displayName,
                date_registered: new Date().toISOString(),
            });
        }
    }
    else {
        const { data: profile } = await supabase_1.default
            .from('owner_profile')
            .select('user_id')
            .eq('user_id', userId)
            .maybeSingle();
        if (!profile) {
            needsProfileSetup = true;
            await supabase_1.default.from('owner_profile').insert({
                user_id: userId,
                full_name: displayName,
                registration_status: 'pending',
                date_registered: new Date().toISOString(),
            });
        }
    }
    return { needsProfileSetup };
}
async function setActiveRole(userId, role) {
    await supabase_1.default.from('users').update({ role }).eq('user_id', userId);
}
async function issueAuthTokens(user, role) {
    const token = (0, auth_1.generateToken)({
        user_id: user.user_id,
        email: user.email,
        role,
    });
    const refreshToken = (0, auth_1.generateRefreshToken)({
        user_id: user.user_id,
        email: user.email,
        role,
    });
    const refreshTokenExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await supabase_1.default.from('refresh_tokens').insert([
        {
            user_id: user.user_id,
            token: refreshToken,
            expires_at: refreshTokenExpiry.toISOString(),
        },
    ]);
    return { token, refreshToken };
}
/** Apply optional customer/owner role for email login (same idea as Google login). */
async function applyRequestedLoginRole(userId, email, currentRole, requestedRole) {
    let finalRole = currentRole;
    let needsProfileSetup = false;
    if (requestedRole && ['customer', 'owner'].includes(requestedRole)) {
        finalRole = requestedRole;
        if (requestedRole !== currentRole) {
            await setActiveRole(userId, requestedRole);
        }
        const ensured = await ensureRoleProfile(userId, email, requestedRole);
        needsProfileSetup = ensured.needsProfileSetup;
    }
    const linked_profiles = await getLinkedProfiles(userId);
    return { finalRole, needsProfileSetup, linked_profiles };
}
/** Link an additional role onto an existing account (register with same email). */
async function linkRoleForExistingUser(user, requestedRole) {
    const linkedBefore = await getLinkedProfiles(user.user_id);
    const hadRole = requestedRole === 'customer' ? linkedBefore.has_customer : linkedBefore.has_owner;
    await setActiveRole(user.user_id, requestedRole);
    const { needsProfileSetup } = await ensureRoleProfile(user.user_id, user.email, requestedRole);
    const linked_profiles = await getLinkedProfiles(user.user_id);
    return {
        finalRole: requestedRole,
        needsProfileSetup,
        linked_profiles,
        roleLinked: !hadRole,
    };
}
/**
 * GET /api/auth/check-email
 * Check if email is already registered
 * Query: { email }
 * Returns: { exists: boolean }
 */
router.get('/check-email', rateLimit_1.rateLimitEmailCheck, async (req, res) => {
    try {
        const { email } = req.query;
        if (!email || typeof email !== 'string') {
            return res.status(400).json({ error: 'Email parameter required' });
        }
        if (!(0, auth_1.validateEmail)(email)) {
            return res.status(400).json({ error: 'Invalid email format' });
        }
        // Check if email exists
        const { data: existingUser, error } = await supabase_1.default
            .from('users')
            .select('user_id')
            .eq('email', email.toLowerCase())
            .maybeSingle();
        if (error && error.code !== 'PGRST116') {
            throw error;
        }
        res.json({
            exists: !!existingUser,
            email: email.toLowerCase(),
        });
    }
    catch (error) {
        console.error('Check email error:', error);
        res.status(500).json({ error: 'Failed to check email' });
    }
});
/**
 * POST /api/auth/google-oauth-exchange
 * PWA redirect flow: exchange authorization code for id_token (requires GOOGLE_CLIENT_SECRET).
 * Body: { code, redirect_uri }
 */
router.post('/google-oauth-exchange', rateLimit_1.rateLimitGoogleLogin, async (req, res) => {
    try {
        const { code, redirect_uri } = req.body;
        if (!code || typeof code !== 'string') {
            return res.status(400).json({ error: 'Authorization code required' });
        }
        if (!redirect_uri || typeof redirect_uri !== 'string') {
            return res.status(400).json({ error: 'redirect_uri required' });
        }
        const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
        if (!secret || !GOOGLE_WEB_CLIENT_ID) {
            return res.status(503).json({
                error: 'Web Google sign-in is not configured. Add GOOGLE_CLIENT_SECRET to packages/backend/.env (from the Web OAuth client in Google Cloud Console).',
            });
        }
        const client = new google_auth_library_1.OAuth2Client(GOOGLE_WEB_CLIENT_ID, secret, redirect_uri);
        const { tokens } = await client.getToken(code);
        if (!tokens.id_token) {
            return res.status(401).json({ error: 'Google did not return an ID token' });
        }
        return res.json({ id_token: tokens.id_token });
    }
    catch (error) {
        console.error('Google OAuth code exchange error:', error);
        return res.status(400).json({
            error: error.message || 'Failed to exchange Google authorization code',
        });
    }
});
/**
 * POST /api/auth/google-login
 * Login or register with Google OAuth
 * Mobile: Body: { id_token, role: 'customer'|'owner' }
 * Web: Body: { id_token } (role optional, selected later)
 */
router.post('/google-login', rateLimit_1.rateLimitGoogleLogin, async (req, res) => {
    try {
        const { id_token, role } = req.body;
        if (!id_token) {
            return res.status(400).json({ error: 'ID token required' });
        }
        // Validate role if provided (mobile flow)
        if (role && !['customer', 'owner'].includes(role)) {
            return res.status(400).json({ error: 'Invalid role. Must be customer or owner.' });
        }
        // Verify Google ID token or Access Token
        let ticket;
        let payload;
        try {
            // Try verifying as ID token first
            ticket = await oauthClient.verifyIdToken({
                idToken: id_token,
                audience: [
                    GOOGLE_CLIENT_ID,
                    '795576483722-kune07tc23bnps6p61d6rivcq1a8fime.apps.googleusercontent.com', // Web Client ID
                    '795576483722-g733gnnvaoi0lad56u2bb4vgco7ag4n4.apps.googleusercontent.com', // Android Client ID
                ],
            });
            payload = ticket.getPayload();
        }
        catch (verifyError) {
            console.warn('ID Token verification failed, trying access token info:', verifyError.message);
            // Fallback: If it's an access token instead of an ID token (common with useGoogleLogin)
            try {
                const userInfoResponse = await fetch(`https://www.googleapis.com/oauth2/v3/userinfo?access_token=${id_token}`);
                if (!userInfoResponse.ok) {
                    throw new Error('Failed to fetch user info with access token');
                }
                payload = await userInfoResponse.json();
            }
            catch (accessTokenError) {
                console.error('❌ [Google Login] Token verification failed entirely:', accessTokenError.message);
                return res.status(401).json({ error: 'Invalid or expired Google token' });
            }
        }
        if (!payload) {
            console.error('❌ [Google Login] Unable to retrieve token payload');
            return res.status(401).json({ error: 'Unable to retrieve token payload' });
        }
        const email = payload.email?.toLowerCase();
        const google_id = payload.sub; // Subject ID from Google
        const full_name = payload.name || '';
        console.log(`🔍 [Google Login] Verified user: ${email} (ID: ${google_id})`);
        if (!email) {
            return res.status(400).json({ error: 'Email not found in token' });
        }
        // Check if user exists (check by email OR google_id)
        const { data: existingUser, error: selectError } = await supabase_1.default
            .from('users')
            .select('*')
            .or(`email.eq.${email},google_id.eq.${google_id}`)
            .maybeSingle();
        if (selectError && selectError.code !== 'PGRST116') {
            console.error('Supabase query error:', selectError);
            throw selectError;
        }
        if (existingUser) {
            if (!existingUser.is_active) {
                void audit_1.AuditService.logActivity(existingUser.user_id, existingUser.role, 'LOGIN_FAILED', {
                    details: { reason: 'account_deactivated', email, method: 'google' },
                    ip: clientIp(req),
                    severity: 'critical',
                });
                return res.status(403).json({
                    error: 'Account has been suspended',
                    accountSuspended: true,
                });
            }
            // User exists - verify Google ID matches if already set
            if (existingUser.google_id && existingUser.google_id !== google_id) {
                return res.status(400).json({ error: 'Email already registered with different account' });
            }
            // Existing Google account should log in, not re-register with a new role.
            // Only backfill missing google_id for accounts that previously used email/password.
            // This follows International OAuth2 standards for "Seamless Account Linking."
            if (!existingUser.google_id && existingUser.email === email) {
                console.log('Linking existing email account to Google ID');
                await supabase_1.default
                    .from('users')
                    .update({ google_id: google_id })
                    .eq('user_id', existingUser.user_id);
            }
            // Allow switching roles on login if requested
            let finalRole = existingUser.role;
            let needsProfileSetup = false;
            if (role && ['customer', 'owner'].includes(role)) {
                if (role !== finalRole) {
                    console.log(`Switching user ${existingUser.user_id} role from ${finalRole} to ${role}`);
                    finalRole = role;
                    await setActiveRole(existingUser.user_id, role);
                }
                const ensured = await ensureRoleProfile(existingUser.user_id, email, role);
                needsProfileSetup = ensured.needsProfileSetup;
            }
            else {
                // Ensure profile for current role exists
                if (finalRole === 'customer' || finalRole === 'owner') {
                    const ensured = await ensureRoleProfile(existingUser.user_id, email, finalRole);
                    needsProfileSetup = ensured.needsProfileSetup;
                }
            }
            const linked_profiles = await getLinkedProfiles(existingUser.user_id);
            // Generate tokens for existing user
            const { token, refreshToken } = await issueAuthTokens({ user_id: existingUser.user_id, email: existingUser.email }, finalRole);
            void audit_1.AuditService.logActivity(existingUser.user_id, finalRole, 'LOGIN_SUCCESS', {
                details: { email: existingUser.email, method: 'google' },
                ip: clientIp(req),
            });
            return res.json({
                success: true,
                token,
                refreshToken,
                user: {
                    user_id: existingUser.user_id,
                    email: existingUser.email,
                    role: finalRole,
                },
                isNewUser: needsProfileSetup,
                needsProfileSetup,
                linked_profiles,
                active_role: finalRole,
                clearance: deriveClearance(linked_profiles),
            });
        }
        // Create new user
        console.log('Creating new user from Google login:', email);
        // For mobile: use the provided role (received during button click)
        // For web: no role provided yet, require role selection
        const userRole = role || null;
        const { data: newUser, error: insertError } = await supabase_1.default
            .from('users')
            .insert([
            {
                email,
                google_id,
                role: userRole || 'customer', // Default to customer if no role provided
                is_active: true,
                is_email_verified: true, // Google-verified emails are considered verified
            },
        ])
            .select()
            .single();
        if (insertError) {
            console.error('Supabase insert error:', insertError);
            if (insertError.code === '23505') { // Unique constraint
                return res.status(400).json({ error: 'Email already registered' });
            }
            throw insertError;
        }
        // Attempt to create profile (for mobile with role or web needing profile later)
        try {
            if (newUser.role === 'customer') {
                await supabase_1.default.from('customer_profile').insert({
                    user_id: newUser.user_id,
                    full_name: full_name || email.split('@')[0],
                });
            }
            else if (newUser.role === 'owner') {
                await supabase_1.default.from('owner_profile').insert({
                    user_id: newUser.user_id,
                    full_name: full_name || email.split('@')[0],
                    registration_status: 'pending',
                });
            }
        }
        catch (profileError) {
            console.error('Error creating profile during Google login:', profileError);
            // Continue anyway - profile can be created later
        }
        const { token, refreshToken } = await issueAuthTokens({ user_id: newUser.user_id, email: newUser.email }, newUser.role);
        const linked_profiles = await getLinkedProfiles(newUser.user_id);
        void audit_1.AuditService.logActivity(newUser.user_id, newUser.role, 'ACCOUNT_REGISTERED', {
            details: { email: newUser.email, method: 'google', role: newUser.role },
            ip: clientIp(req),
        });
        void audit_1.AuditService.logActivity(newUser.user_id, newUser.role, 'LOGIN_SUCCESS', {
            details: { email: newUser.email, method: 'google', is_new_user: true },
            ip: clientIp(req),
        });
        res.status(201).json({
            success: true,
            token,
            refreshToken,
            user: {
                user_id: newUser.user_id,
                email: newUser.email,
                role: newUser.role,
            },
            isNewUser: true,
            nextStep: role ? 'profile-setup' : 'select-role', // Mobile: profile setup; Web: role selection
            linked_profiles,
            active_role: newUser.role,
            clearance: deriveClearance(linked_profiles),
        });
    }
    catch (error) {
        console.error('Google login error:', error);
        res.status(400).json({ error: error.message || 'Google login failed' });
    }
});
/**
 * POST /api/auth/email-register
 * Register with email and password
 * Body: { email, password, full_name }
 */
router.post('/email-register', rateLimit_1.rateLimitRegister, (0, validation_1.validateRequest)(schemas_1.RegisterEmailSchema), async (req, res) => {
    try {
        const { email, password, full_name } = req.body;
        const emailLower = email.toLowerCase().trim();
        // Validate email format
        if (!(0, auth_1.validateEmail)(emailLower)) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(400).json({ error: 'Invalid email format' });
        }
        // Validate password strength
        const passwordValidation = (0, auth_1.validatePassword)(password);
        if (!passwordValidation.valid) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(400).json({ error: passwordValidation.error });
        }
        // Validate full name
        if (full_name.trim().length < 2) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(400).json({ error: 'Full name must be at least 2 characters' });
        }
        // Check if email already exists
        const { data: existingUser, error: selectError } = await supabase_1.default
            .from('users')
            .select('user_id')
            .eq('email', emailLower)
            .maybeSingle();
        if (selectError && selectError.code !== 'PGRST116') {
            throw selectError;
        }
        if (existingUser) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(409).json({ error: 'Email already registered. Please log in.' });
        }
        // Hash password
        const password_hash = await (0, auth_1.hashPassword)(password);
        // Create new user (email not yet verified)
        const { data: newUser, error: insertError } = await supabase_1.default
            .from('users')
            .insert([
            {
                email: emailLower,
                password_hash,
                role: 'customer',
                is_active: true,
                is_email_verified: false,
            },
        ])
            .select()
            .single();
        if (insertError) {
            console.error('User creation error:', insertError);
            const mapped = respondUserInsertError(res, insertError);
            if (mapped)
                return mapped;
            if (insertError.code === '23505') { // Unique constraint violation
                (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
                return res.status(409).json({ error: 'Email already registered' });
            }
            throw insertError;
        }
        const { error: profileError } = await supabase_1.default.from('customer_profile').insert({
            user_id: newUser.user_id,
            full_name: full_name.trim(),
            date_registered: new Date().toISOString(),
        });
        if (profileError) {
            console.error('Customer profile creation error:', profileError);
            await supabase_1.default.from('users').delete().eq('user_id', newUser.user_id);
            throw profileError;
        }
        // Generate verification token (24 hour expiry)
        const verificationToken = (0, auth_1.generateVerificationToken)(emailLower);
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
        // Store verification token in database
        const { error: tokenError } = await supabase_1.default
            .from('email_verification_tokens')
            .insert([
            {
                user_id: newUser.user_id,
                token: verificationToken,
                email: emailLower,
                expires_at: expiresAt.toISOString(),
            },
        ]);
        if (tokenError) {
            console.error('Token storage error:', tokenError);
            throw tokenError;
        }
        const verificationLink = `${email_1.emailConfig.frontendUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(emailLower)}`;
        const emailTemplate = email_1.emailTemplates.verificationEmail(verificationLink, verificationToken);
        const emailSent = await (0, email_1.sendEmail)(emailLower, emailTemplate.subject, emailTemplate.html, emailTemplate.text);
        if (!emailSent) {
            console.warn('Verification email failed to send, but registration continues');
        }
        void audit_1.AuditService.logActivity(newUser.user_id, 'customer', 'ACCOUNT_REGISTERED', {
            details: { email: emailLower, method: 'email', role: 'customer' },
            ip: clientIp(req),
        });
        res.status(201).json({
            success: true,
            message: 'Registration successful. Please check your email to verify your account.',
            user_id: newUser.user_id,
            email: emailLower,
            requiresEmailVerification: true,
            verification_code: verificationToken,
        });
    }
    catch (error) {
        console.error('Email register error:', error);
        (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
        res.status(400).json({ error: error.message || 'Registration failed' });
    }
});
/**
 * POST /api/auth/email-login
 * Login with email and password
 * Body: { email, password }
 */
router.post('/email-login', rateLimit_1.rateLimitLogin, (0, validation_1.validateRequest)(schemas_1.LoginEmailSchema), async (req, res) => {
    try {
        const { email, password } = req.body;
        const emailLower = email.toLowerCase().trim();
        // Find user by email
        const { data: user, error: selectError } = await supabase_1.default
            .from('users')
            .select('*')
            .eq('email', emailLower)
            .maybeSingle();
        if (selectError) {
            console.error('Database error:', selectError);
            throw selectError;
        }
        if (!user) {
            (0, rateLimit_1.recordLoginRateLimitFailure)(res);
            void audit_1.AuditService.log({
                action_type: 'LOGIN_FAILED',
                actor_id: emailLower,
                actor_role: 'system',
                details: { reason: 'unknown_email', email: emailLower },
                severity: 'warning',
                ip_address: clientIp(req),
            });
            return res.status(401).json({ error: 'Email or password incorrect' });
        }
        // Check if user registered with password
        if (!user.password_hash) {
            (0, rateLimit_1.recordLoginRateLimitFailure)(res);
            void audit_1.AuditService.log({
                action_type: 'LOGIN_FAILED',
                actor_id: user.user_id,
                actor_role: 'system',
                details: { reason: 'wrong_provider', email: emailLower },
                severity: 'warning',
                ip_address: clientIp(req),
            });
            return res.status(401).json({ error: 'Please use Google Sign-In for this account' });
        }
        // Verify password
        const passwordValid = await (0, auth_1.verifyPassword)(password, user.password_hash);
        if (!passwordValid) {
            (0, rateLimit_1.recordLoginRateLimitFailure)(res);
            void audit_1.AuditService.log({
                action_type: 'LOGIN_FAILED',
                actor_id: user.user_id,
                actor_role: 'system',
                details: { reason: 'bad_password', email: emailLower },
                severity: 'warning',
                ip_address: clientIp(req),
            });
            return res.status(401).json({ error: 'Email or password incorrect' });
        }
        // Check if email is verified
        if (!user.is_email_verified) {
            return res.status(403).json({
                error: 'Please verify your email first',
                needsVerification: true,
                email: emailLower,
            });
        }
        // Check if account is active
        if (!user.is_active) {
            void audit_1.AuditService.log({
                action_type: 'LOGIN_FAILED',
                actor_id: user.user_id,
                actor_role: 'system',
                details: { reason: 'account_deactivated', email: emailLower },
                severity: 'critical',
                ip_address: clientIp(req),
            });
            return res.status(401).json({ error: 'Account has been deactivated' });
        }
        // Generate tokens
        const token = (0, auth_1.generateToken)({
            user_id: user.user_id,
            email: user.email,
            role: user.role,
        });
        const refreshToken = (0, auth_1.generateRefreshToken)({
            user_id: user.user_id,
            email: user.email,
            role: user.role,
        });
        // Store refresh token in database
        const refreshTokenExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
        await supabase_1.default.from('refresh_tokens').insert([
            {
                user_id: user.user_id,
                token: refreshToken,
                expires_at: refreshTokenExpiry.toISOString(),
            },
        ]);
        void audit_1.AuditService.log({
            action_type: 'LOGIN_SUCCESS',
            actor_id: user.user_id,
            actor_role: user.role,
            details: { email: user.email, method: 'email' },
            severity: 'info',
            ip_address: clientIp(req),
        });
        res.json({
            success: true,
            token,
            refreshToken,
            user: {
                user_id: user.user_id,
                email: user.email,
                role: user.role,
                is_active: user.is_active,
            },
        });
    }
    catch (error) {
        console.error('Email login error:', error);
        res.status(401).json({ error: error.message || 'Login failed' });
    }
});
/**
 * GET /api/auth/status
 * Check system maintenance status
 */
router.get('/status', async (req, res) => {
    try {
        const status = await system_settings_1.SystemSettingsService.getMaintenanceStatus();
        if (status.enabled) {
            return res.status(503).json({
                maintenance: true,
                message: status.message
            });
        }
        res.json({ maintenance: false });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to check status' });
    }
});
/**
 * POST /api/auth/register
 * Backward-compatible mobile endpoint
 * Body: { email, password, role: 'customer' | 'owner' }
 * Returns: { user, token, refreshToken }
 */
router.post('/register', rateLimit_1.rateLimitRegister, async (req, res) => {
    try {
        const { email, password, role } = req.body;
        if (!email || !password) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(400).json({ message: 'Email and password required' });
        }
        const selectedRole = role || 'customer';
        if (!['customer', 'owner'].includes(selectedRole)) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(400).json({ message: 'Invalid role. Must be customer or owner.' });
        }
        const emailLower = String(email).toLowerCase().trim();
        if (!(0, auth_1.validateEmail)(emailLower)) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(400).json({ message: 'Invalid email format' });
        }
        const passwordValidation = (0, auth_1.validatePassword)(password);
        if (!passwordValidation.valid) {
            (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
            return res.status(400).json({ message: passwordValidation.error || 'Invalid password' });
        }
        const { data: existingUser, error: existingUserError } = await supabase_1.default
            .from('users')
            .select('user_id, email, role, password_hash, google_id, is_active')
            .eq('email', emailLower)
            .maybeSingle();
        if (existingUserError && existingUserError.code !== 'PGRST116') {
            throw existingUserError;
        }
        if (existingUser) {
            if (!existingUser.is_active) {
                (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
                return res.status(403).json({ message: 'Account has been deactivated' });
            }
            if (!existingUser.password_hash) {
                (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
                return res.status(409).json({
                    message: 'This email uses Google Sign-In. Sign in with Google to add another role.',
                });
            }
            const passwordValid = await (0, auth_1.verifyPassword)(password, existingUser.password_hash);
            if (!passwordValid) {
                (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
                return res.status(401).json({ message: 'Email already registered. Use your existing password to add this role.' });
            }
            const { finalRole, needsProfileSetup, linked_profiles, roleLinked } = await linkRoleForExistingUser(existingUser, selectedRole);
            const { token, refreshToken } = await issueAuthTokens({ user_id: existingUser.user_id, email: existingUser.email }, finalRole);
            return res.status(200).json({
                success: true,
                user: {
                    user_id: existingUser.user_id,
                    email: existingUser.email,
                    role: finalRole,
                },
                token,
                refreshToken,
                needsProfileSetup,
                roleLinked,
                linked_profiles,
                active_role: finalRole,
                clearance: deriveClearance(linked_profiles),
                message: roleLinked
                    ? `${selectedRole === 'owner' ? 'Owner' : 'Customer'} profile added to your account.`
                    : 'Signed in to your existing account.',
            });
        }
        const password_hash = await (0, auth_1.hashPassword)(password);
        const { data: newUser, error: insertError } = await supabase_1.default
            .from('users')
            .insert([
            {
                email: emailLower,
                password_hash,
                role: selectedRole,
                is_active: true,
                is_email_verified: true, // mobile compatibility flow
            },
        ])
            .select()
            .single();
        if (insertError) {
            const mapped = respondUserInsertError(res, insertError);
            if (mapped)
                return mapped;
            if (insertError.code === '23505') {
                (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
                return res.status(409).json({ message: 'Email already registered' });
            }
            throw insertError;
        }
        // Create role profile record immediately
        if (selectedRole === 'customer') {
            const { error: customerProfileError } = await supabase_1.default
                .from('customer_profile')
                .insert([
                {
                    user_id: newUser.user_id,
                    full_name: emailLower.split('@')[0],
                    contact_number: null,
                    profile_image_url: null,
                    date_registered: new Date().toISOString(),
                },
            ]);
            if (customerProfileError && customerProfileError.code !== '23505') {
                throw customerProfileError;
            }
        }
        else {
            const { error: ownerProfileError } = await supabase_1.default
                .from('owner_profile')
                .insert([
                {
                    user_id: newUser.user_id,
                    full_name: emailLower.split('@')[0],
                    contact_number: null,
                    government_id_type: null,
                    government_id_number: null,
                    registration_status: 'pending',
                    date_registered: new Date().toISOString(),
                },
            ]);
            if (ownerProfileError && ownerProfileError.code !== '23505') {
                throw ownerProfileError;
            }
        }
        const { token, refreshToken } = await issueAuthTokens({ user_id: newUser.user_id, email: newUser.email }, newUser.role);
        const linked_profiles = await getLinkedProfiles(newUser.user_id);
        void audit_1.AuditService.logActivity(newUser.user_id, newUser.role, 'ACCOUNT_REGISTERED', {
            details: { email: newUser.email, method: 'email', role: newUser.role },
            ip: clientIp(req),
        });
        res.status(201).json({
            success: true,
            user: {
                user_id: newUser.user_id,
                email: newUser.email,
                role: newUser.role,
            },
            token,
            refreshToken,
            needsProfileSetup: true,
            linked_profiles,
            active_role: newUser.role,
            clearance: deriveClearance(linked_profiles),
            message: 'Registration successful',
        });
    }
    catch (error) {
        console.error('Mobile register error:', error);
        (0, rateLimit_1.recordRegisterRateLimitFailure)(res);
        res.status(400).json({ message: error.message || 'Registration failed' });
    }
});
/**
 * POST /api/auth/login
 * Backward-compatible mobile endpoint
 * Body: { email, password, role?: 'customer' | 'owner' }
 */
router.post('/login', rateLimit_1.rateLimitLogin, async (req, res) => {
    try {
        const { email, password, role } = req.body;
        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password required' });
        }
        if (role && !['customer', 'owner'].includes(role)) {
            return res.status(400).json({ message: 'Invalid role. Must be customer or owner.' });
        }
        const emailLower = String(email).toLowerCase().trim();
        const { data: user, error: selectError } = await supabase_1.default
            .from('users')
            .select('*')
            .eq('email', emailLower)
            .maybeSingle();
        if (selectError) {
            throw selectError;
        }
        if (!user) {
            (0, rateLimit_1.recordLoginRateLimitFailure)(res);
            void audit_1.AuditService.logActivity(emailLower, 'system', 'LOGIN_FAILED', {
                details: { reason: 'unknown_email', email: emailLower, method: 'email' },
                ip: clientIp(req),
                severity: 'warning',
            });
            return res.status(401).json({ message: 'Email or password incorrect' });
        }
        if (!user.password_hash) {
            (0, rateLimit_1.recordLoginRateLimitFailure)(res);
            void audit_1.AuditService.logActivity(user.user_id, user.role, 'LOGIN_FAILED', {
                details: { reason: 'wrong_provider', email: emailLower, method: 'email' },
                ip: clientIp(req),
                severity: 'warning',
            });
            return res.status(401).json({
                message: 'This account uses Google Sign-In. Tap "Sign in with Google" instead.',
            });
        }
        const passwordValid = await (0, auth_1.verifyPassword)(password, user.password_hash);
        if (!passwordValid) {
            (0, rateLimit_1.recordLoginRateLimitFailure)(res);
            void audit_1.AuditService.logActivity(user.user_id, user.role, 'LOGIN_FAILED', {
                details: { reason: 'bad_password', email: emailLower, method: 'email' },
                ip: clientIp(req),
                severity: 'warning',
            });
            return res.status(401).json({ message: 'Email or password incorrect' });
        }
        if (!user.is_active) {
            (0, rateLimit_1.recordLoginRateLimitFailure)(res);
            void audit_1.AuditService.logActivity(user.user_id, user.role, 'LOGIN_FAILED', {
                details: { reason: 'account_deactivated', email: emailLower, method: 'email' },
                ip: clientIp(req),
                severity: 'critical',
            });
            return res.status(401).json({ message: 'Account has been deactivated' });
        }
        const { finalRole, needsProfileSetup, linked_profiles } = await applyRequestedLoginRole(user.user_id, user.email, user.role, role);
        const { token, refreshToken } = await issueAuthTokens({ user_id: user.user_id, email: user.email }, finalRole);
        void audit_1.AuditService.logActivity(user.user_id, finalRole, 'LOGIN_SUCCESS', {
            details: { email: user.email, method: 'email' },
            ip: clientIp(req),
        });
        res.json({
            success: true,
            user: {
                user_id: user.user_id,
                email: user.email,
                role: finalRole,
            },
            token,
            refreshToken,
            needsProfileSetup,
            linked_profiles,
            active_role: finalRole,
            clearance: deriveClearance(linked_profiles),
            message: 'Login successful',
        });
    }
    catch (error) {
        console.error('Mobile login error:', error);
        (0, rateLimit_1.recordLoginRateLimitFailure)(res);
        res.status(401).json({ message: error.message || 'Login failed' });
    }
});
/**
 * POST /api/auth/verify-email
 * Verify email with token
 * Body: { token }
 */
router.post('/verify-email', async (req, res) => {
    try {
        const rawToken = req.body?.token;
        if (!rawToken || typeof rawToken !== 'string') {
            return res.status(400).json({ error: 'Verification token required' });
        }
        const token = rawToken.trim();
        const tokenRecord = await findEmailVerificationToken(token);
        if (!tokenRecord) {
            return res.status(400).json({ error: 'Invalid verification token' });
        }
        const result = await completeEmailVerification(tokenRecord);
        if (!result.ok) {
            return res.status(result.status).json({ error: result.error });
        }
        if (result.alreadyVerified) {
            return res.json({ success: true, message: 'Email already verified', nextStep: 'select-role' });
        }
        void audit_1.AuditService.logActivity(tokenRecord.user_id, 'customer', 'EMAIL_VERIFIED', {
            details: { email: tokenRecord.email },
            ip: clientIp(req),
        });
        res.json({
            success: true,
            message: 'Email verified successfully',
            nextStep: 'select-role',
        });
    }
    catch (error) {
        console.error('Email verification error:', error);
        res.status(400).json({ error: error.message || 'Verification failed' });
    }
});
/**
 * GET /api/auth/verify-email-link/:token
 * Verify email from click link in email
 * For email links, returns success or error
 */
router.get('/verify-email-link/:token', async (req, res) => {
    try {
        const rawToken = req.params.token;
        const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
        if (!token) {
            return res.status(400).json({ error: 'Verification token required' });
        }
        const tokenRecord = await findEmailVerificationToken(token);
        if (!tokenRecord) {
            return res.status(400).json({ error: 'Invalid verification token' });
        }
        const result = await completeEmailVerification(tokenRecord);
        if (!result.ok) {
            return res.status(result.status).json({ error: result.error });
        }
        if (result.alreadyVerified) {
            return res.json({ success: true, message: 'Email already verified' });
        }
        void audit_1.AuditService.logActivity(tokenRecord.user_id, 'customer', 'EMAIL_VERIFIED', {
            details: { email: tokenRecord.email, method: 'link' },
            ip: clientIp(req),
        });
        res.json({
            success: true,
            message: 'Email verified successfully',
        });
    }
    catch (error) {
        console.error('Email verification link error:', error);
        res.status(400).json({ error: error.message || 'Verification failed' });
    }
});
/**
 * POST /api/auth/resend-verification
 * Resend verification email
 * Body: { email }
 */
router.post('/resend-verification', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) {
            return res.status(400).json({ error: 'Email required' });
        }
        const emailLower = email.toLowerCase().trim();
        // Find user
        const { data: user, error: userError } = await supabase_1.default
            .from('users')
            .select('*')
            .eq('email', emailLower)
            .maybeSingle();
        if (userError && userError.code !== 'PGRST116') {
            throw userError;
        }
        if (!user) {
            // Don't reveal if email exists (security best practice)
            return res.json({
                success: true,
                message: 'If account exists, verification email sent',
            });
        }
        if (user.is_email_verified) {
            return res.json({
                success: true,
                message: 'Email already verified',
            });
        }
        // Generate new verification token
        const verificationToken = (0, auth_1.generateVerificationToken)(emailLower);
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        // Delete old tokens
        await supabase_1.default
            .from('email_verification_tokens')
            .delete()
            .eq('user_id', user.user_id);
        // Store new token
        const { error: tokenError } = await supabase_1.default
            .from('email_verification_tokens')
            .insert([
            {
                user_id: user.user_id,
                token: verificationToken,
                email: emailLower,
                expires_at: expiresAt.toISOString(),
            },
        ]);
        if (tokenError)
            throw tokenError;
        // Send email
        const verificationLink = `${email_1.emailConfig.frontendUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(emailLower)}`;
        const emailTemplate = email_1.emailTemplates.verificationEmail(verificationLink, verificationToken);
        await (0, email_1.sendEmail)(emailLower, emailTemplate.subject, emailTemplate.html, emailTemplate.text);
        res.json({
            success: true,
            message: 'Verification email resent',
            verification_code: verificationToken,
        });
    }
    catch (error) {
        console.error('Resend verification error:', error);
        res.status(400).json({ error: error.message || 'Resend failed' });
    }
});
/**
 * POST /api/auth/forgot-password
 * Request password reset email
 * Body: { email }
 */
router.post('/forgot-password', rateLimit_1.rateLimitPasswordReset, async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) {
            return res.status(400).json({ error: 'Email required' });
        }
        const emailLower = email.toLowerCase().trim();
        // Find user
        const { data: user, error: userError } = await supabase_1.default
            .from('users')
            .select('*')
            .eq('email', emailLower)
            .maybeSingle();
        if (userError && userError.code !== 'PGRST116') {
            throw userError;
        }
        // Always return success message (don't reveal if email exists)
        if (!user || !user.password_hash) {
            return res.json({
                success: true,
                message: 'If account exists, password reset email sent',
            });
        }
        // Generate reset token  (1 hour expiry)
        const resetToken = (0, auth_1.generateResetToken)(emailLower);
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
        // Delete old reset tokens
        await supabase_1.default
            .from('password_reset_tokens')
            .delete()
            .eq('user_id', user.user_id)
            .eq('used_at', null);
        // Store reset token
        const { error: tokenError } = await supabase_1.default
            .from('password_reset_tokens')
            .insert([
            {
                user_id: user.user_id,
                token: resetToken,
                expires_at: expiresAt.toISOString(),
            },
        ]);
        if (tokenError)
            throw tokenError;
        // Send email with reset link
        const resetLink = `${email_1.emailConfig.frontendUrl}/reset-password?token=${resetToken}`;
        const emailTemplate = email_1.emailTemplates.resetPasswordEmail(resetLink);
        await (0, email_1.sendEmail)(emailLower, emailTemplate.subject, emailTemplate.html, emailTemplate.text);
        void audit_1.AuditService.log({
            action_type: 'PASSWORD_RESET_REQUESTED',
            actor_id: user.user_id,
            actor_role: user.role,
            details: { email: emailLower },
            severity: 'warning',
            ip_address: clientIp(req),
        });
        res.json({
            success: true,
            message: 'If account exists, password reset email sent',
        });
    }
    catch (error) {
        console.error('Forgot password error:', error);
        res.status(400).json({ error: error.message || 'Password reset request failed' });
    }
});
/**
 * POST /api/auth/reset-password
 * Reset password with token
 * Body: { token, newPassword, confirmPassword }
 */
router.post('/reset-password', async (req, res) => {
    try {
        const { token, newPassword, confirmPassword } = req.body;
        if (!token || !newPassword || !confirmPassword) {
            return res.status(400).json({ error: 'Token and password required' });
        }
        if (newPassword !== confirmPassword) {
            return res.status(400).json({ error: 'Passwords do not match' });
        }
        // Validate password strength
        const passwordValidation = (0, auth_1.validatePassword)(newPassword);
        if (!passwordValidation.valid) {
            return res.status(400).json({ error: passwordValidation.error });
        }
        // Verify reset token
        const { data: tokenRecord, error: tokenError } = await supabase_1.default
            .from('password_reset_tokens')
            .select('*')
            .eq('token', token)
            .maybeSingle();
        if (tokenError && tokenError.code !== 'PGRST116') {
            throw tokenError;
        }
        if (!tokenRecord) {
            return res.status(400).json({ error: 'Invalid reset token' });
        }
        // Check if expired
        if (new Date(tokenRecord.expires_at) < new Date()) {
            return res.status(400).json({ error: 'Reset token has expired' });
        }
        // Check if already used
        if (tokenRecord.used_at) {
            return res.status(400).json({ error: 'Reset token already used' });
        }
        // Hash new password
        const password_hash = await (0, auth_1.hashPassword)(newPassword);
        // Update user password
        const { error: updateError } = await supabase_1.default
            .from('users')
            .update({ password_hash })
            .eq('user_id', tokenRecord.user_id);
        if (updateError)
            throw updateError;
        // Mark token as used
        const { error: tokenUpdateError } = await supabase_1.default
            .from('password_reset_tokens')
            .update({ used_at: new Date().toISOString() })
            .eq('reset_token_id', tokenRecord.reset_token_id);
        if (tokenUpdateError) {
            console.warn('Failed to mark reset token as used:', tokenUpdateError);
        }
        // Invalidate all refresh tokens (logout all sessions)
        await supabase_1.default
            .from('refresh_tokens')
            .update({ revoked_at: new Date().toISOString() })
            .eq('user_id', tokenRecord.user_id);
        void audit_1.AuditService.log({
            action_type: 'PASSWORD_RESET_COMPLETED',
            actor_id: tokenRecord.user_id,
            actor_role: 'system',
            details: { reason: 'reset_via_token' },
            severity: 'critical',
            ip_address: clientIp(req),
        });
        res.json({
            success: true,
            message: 'Password reset successfully. Please log in.',
        });
    }
    catch (error) {
        console.error('Reset password error:', error);
        res.status(400).json({ error: error.message || 'Password reset failed' });
    }
});
/**
 * GET /api/auth/reset-password/:token
 * Validate reset token
 * Returns: { valid: boolean }
 */
router.get('/reset-password/:token', async (req, res) => {
    try {
        const { token } = req.params;
        if (!token) {
            return res.status(400).json({ error: 'Token required' });
        }
        // Check token validity
        const { data: tokenRecord, error: tokenError } = await supabase_1.default
            .from('password_reset_tokens')
            .select('*')
            .eq('token', token)
            .maybeSingle();
        if (tokenError && tokenError.code !== 'PGRST116') {
            throw tokenError;
        }
        if (!tokenRecord) {
            return res.json({ valid: false, error: 'Invalid token' });
        }
        if (new Date(tokenRecord.expires_at) < new Date()) {
            return res.json({ valid: false, error: 'Token expired' });
        }
        if (tokenRecord.used_at) {
            return res.json({ valid: false, error: 'Token already used' });
        }
        res.json({ valid: true });
    }
    catch (error) {
        console.error('Validate reset token error:', error);
        res.status(400).json({ error: error.message || 'Validation failed' });
    }
});
/**
 * POST /api/auth/refresh-token
 * Refresh JWT token using refresh token
 * Body: { refreshToken } OR Cookie: refresh_token
 */
router.post('/refresh-token', async (req, res) => {
    try {
        const refreshToken = req.body.refreshToken || req.cookies?.refresh_token;
        if (!refreshToken) {
            return res.status(401).json({ error: 'Refresh token required' });
        }
        // Verify and decode refresh token
        const decoded = (0, auth_1.verifyRefreshToken)(refreshToken);
        if (!decoded) {
            return res.status(401).json({ error: 'Invalid refresh token' });
        }
        // Check if token exists and is not revoked
        const { data: tokenRecord, error: tokenError } = await supabase_1.default
            .from('refresh_tokens')
            .select('*')
            .eq('token', refreshToken)
            .maybeSingle();
        if (tokenError)
            throw tokenError;
        if (!tokenRecord || tokenRecord.revoked_at) {
            return res.status(401).json({ error: 'Token has been revoked' });
        }
        // Check if expired
        if (new Date(tokenRecord.expires_at) < new Date()) {
            return res.status(401).json({ error: 'Refresh token expired' });
        }
        // Get user
        const { data: user, error: userError } = await supabase_1.default
            .from('users')
            .select('*')
            .eq('user_id', decoded.user_id)
            .single();
        if (userError || !user) {
            throw new Error('User not found');
        }
        // Generate new JWT
        const newToken = (0, auth_1.generateToken)({
            user_id: user.user_id,
            email: user.email,
            role: user.role,
        });
        res.json({
            success: true,
            token: newToken,
            user: {
                user_id: user.user_id,
                email: user.email,
                role: user.role,
            },
        });
    }
    catch (error) {
        console.error('Refresh token error:', error);
        res.status(401).json({ error: error.message || 'Token refresh failed' });
    }
});
/**
 * POST /api/auth/select-role
 * Create profile for selected role (customer or owner)
 * Requires: auth token
 * Body: { role: 'customer' | 'owner' }
 */
router.post('/select-role', auth_2.authMiddleware, async (req, res) => {
    try {
        const { role } = req.body;
        const user_id = req.user?.user_id;
        const email = req.user?.email;
        if (!user_id || !email) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!['customer', 'owner'].includes(role)) {
            return res.status(400).json({ error: 'Invalid role. Must be customer or owner.' });
        }
        await setActiveRole(user_id, role);
        const { needsProfileSetup } = await ensureRoleProfile(user_id, email, role);
        const linked_profiles = await getLinkedProfiles(user_id);
        const { token, refreshToken } = await issueAuthTokens({ user_id, email }, role);
        void audit_1.AuditService.logActivity(user_id, role, 'ROLE_SELECTED', {
            details: { email, role },
            ip: clientIp(req),
        });
        res.json({
            success: true,
            message: `Switched to ${role}`,
            role,
            active_role: role,
            user: {
                user_id,
                email,
                role,
            },
            token,
            refreshToken,
            needsProfileSetup,
            linked_profiles,
            clearance: deriveClearance(linked_profiles),
        });
    }
    catch (error) {
        console.error('Select role error:', error);
        res.status(400).json({ error: error.message || 'Failed to select role' });
    }
});
/**
 * GET /api/auth/me
 * Get current authenticated user
 * Requires: auth token
 */
router.get('/me', auth_2.authMiddleware, async (req, res) => {
    try {
        const user_id = req.user?.user_id;
        if (!user_id) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        // Get user
        const { data: user, error: userError } = await supabase_1.default
            .from('users')
            .select('*')
            .eq('user_id', user_id)
            .single();
        if (userError || !user) {
            return res.status(404).json({ error: 'User not found' });
        }
        // Get role-specific profile
        let profile = null;
        if (user.role === 'customer') {
            const { data: customerProfile } = await supabase_1.default
                .from('customer_profile')
                .select('*')
                .eq('user_id', user_id)
                .single();
            profile = customerProfile;
        }
        else if (user.role === 'owner') {
            const { data: ownerProfile } = await supabase_1.default
                .from('owner_profile')
                .select('*')
                .eq('user_id', user_id)
                .single();
            profile = ownerProfile;
        }
        else if (user.role === 'admin') {
            const { data: adminProfile } = await supabase_1.default
                .from('admin_profile')
                .select('*')
                .eq('user_id', user_id)
                .single();
            profile = adminProfile;
        }
        const linked_profiles = await getLinkedProfiles(user_id);
        res.json({
            user: {
                user_id: user.user_id,
                email: user.email,
                role: user.role,
                is_active: user.is_active,
                created_at: user.created_at,
            },
            profile,
            linked_profiles,
            active_role: user.role,
            clearance: deriveClearance(linked_profiles),
        });
    }
    catch (error) {
        console.error('Get user error:', error);
        res.status(400).json({ error: error.message || 'Failed to get user' });
    }
});
/**
 * POST /api/auth/logout
 * Logout (clear token on client side)
 */
router.post('/logout', (req, res) => {
    res.json({
        success: true,
        message: 'Logged out successfully. Please clear token on client side.',
    });
});
/**
 * POST /api/auth/upload-profile-photo
 * Profile photo upload via service role (PWA/mobile — no direct anon storage).
 */
router.post('/upload-profile-photo', auth_2.authMiddleware, profilePhotoUploadParser, (0, validation_1.validateRequest)(schemas_1.ProfilePhotoUploadSchema), async (req, res) => {
    try {
        const user_id = req.user?.user_id;
        if (!user_id) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const { image_data, content_type } = req.body;
        const buffer = (0, image_storage_1.parseBase64Image)(image_data);
        if (buffer.length > env_1.MAX_PHOTO_UPLOAD_BYTES) {
            return res.status(400).json({
                error: `Image exceeds maximum size (${env_1.MAX_PHOTO_UPLOAD_BYTES / (1024 * 1024)} MB)`,
            });
        }
        const ext = (0, image_storage_1.extensionForMime)(content_type);
        const objectPath = `profiles/${user_id}/${(0, crypto_1.randomUUID)()}.${ext}`;
        const publicUrl = await (0, image_storage_1.uploadToDocumentsBucket)(objectPath, buffer, content_type);
        res.json({
            success: true,
            photo_url: publicUrl,
        });
    }
    catch (error) {
        console.error('Profile photo upload error:', error);
        res.status(500).json({ error: error.message || 'Failed to upload profile photo' });
    }
});
/**
 * PUT /api/auth/profile
 * Update user profile (full_name, contact_number, profile_picture)
 * Protected: authMiddleware
 */
router.put('/profile', auth_2.authMiddleware, async (req, res) => {
    try {
        const { full_name, contact_number, phone, profile_picture } = req.body;
        const user_id = req.user?.user_id;
        const normalizedContactNumber = contact_number ?? phone;
        if (!user_id) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        // Validate input
        if (full_name !== undefined && (!full_name || full_name.trim().length < 2)) {
            return res.status(400).json({ error: 'Full name must be at least 2 characters' });
        }
        let storedContact = undefined;
        if (normalizedContactNumber !== undefined) {
            if (normalizedContactNumber === null || String(normalizedContactNumber).trim() === '') {
                storedContact = null;
            }
            else {
                const normalized = (0, phone_1.normalizePhilippinePhone)(String(normalizedContactNumber));
                if (!normalized) {
                    return res.status(400).json({
                        error: 'Invalid contact number. Use 10-digit Philippine mobile (9XXXXXXXXX).',
                    });
                }
                storedContact = normalized;
            }
        }
        // Get user's role to determine which profile table to update
        const { data: user, error: userError } = await supabase_1.default
            .from('users')
            .select('role')
            .eq('user_id', user_id)
            .single();
        if (userError || !user) {
            return res.status(404).json({ error: 'User not found' });
        }
        // Update the appropriate profile table based on role
        const profile_table = user.role === 'customer' ? 'customer_profile' : 'owner_profile';
        const updateData = {};
        if (full_name !== undefined)
            updateData.full_name = full_name.trim();
        if (storedContact !== undefined)
            updateData.contact_number = storedContact;
        // Support multiple field names for profile images across different tables
        const imageField = user.role === 'customer' ? 'profile_image_url' : 'profile_picture';
        if (req.body.profile_picture !== undefined)
            updateData[imageField] = req.body.profile_picture;
        if (req.body.photo_url !== undefined)
            updateData[imageField] = req.body.photo_url;
        if (req.body.profile_image_url !== undefined)
            updateData[imageField] = req.body.profile_image_url;
        if (Object.keys(updateData).length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }
        // Ensure profile row exists, then update (or create if missing)
        const { data: existingProfile, error: existingProfileError } = await supabase_1.default
            .from(profile_table)
            .select('user_id')
            .eq('user_id', user_id)
            .maybeSingle();
        if (existingProfileError && existingProfileError.code !== 'PGRST116') {
            console.error('Profile lookup error:', existingProfileError);
            return res.status(500).json({ error: 'Failed to load profile' });
        }
        let updatedProfile = null;
        if (existingProfile) {
            const { data, error: updateError } = await supabase_1.default
                .from(profile_table)
                .update(updateData)
                .eq('user_id', user_id)
                .select()
                .single();
            if (updateError) {
                console.error('Profile update error:', updateError);
                return res.status(500).json({ error: 'Failed to update profile' });
            }
            updatedProfile = data;
        }
        else {
            const insertData = {
                user_id,
                ...updateData,
            };
            if (profile_table === 'owner_profile') {
                insertData.registration_status = insertData.registration_status ?? 'pending';
            }
            const { data, error: insertError } = await supabase_1.default
                .from(profile_table)
                .insert([insertData])
                .select()
                .single();
            if (insertError) {
                console.error('Profile insert error:', insertError);
                return res.status(500).json({ error: 'Failed to create profile' });
            }
            updatedProfile = data;
        }
        if (updatedProfile) {
            updatedProfile.photo_url = updatedProfile.profile_image_url || updatedProfile.profile_picture;
        }
        res.json({
            success: true,
            message: 'Profile updated successfully',
            profile: updatedProfile,
        });
    }
    catch (error) {
        console.error('Profile update error:', error);
        res.status(500).json({ error: error.message || 'Failed to update profile' });
    }
});
/**
 * PUT /api/auth/change-password
 * Change password with old password verification
 * Protected: authMiddleware
 * Body: { oldPassword, newPassword, confirmPassword }
 */
router.put('/change-password', auth_2.authMiddleware, async (req, res) => {
    try {
        const { oldPassword, newPassword, confirmPassword } = req.body;
        const user_id = req.user?.user_id;
        if (!user_id) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        // Validate input
        if (!oldPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({ error: 'All password fields are required' });
        }
        if (newPassword !== confirmPassword) {
            return res.status(400).json({ error: 'New passwords do not match' });
        }
        // Validate new password strength
        const passwordValidation = (0, auth_1.validatePassword)(newPassword);
        if (!passwordValidation.valid) {
            return res.status(400).json({
                error: 'Password does not meet requirements',
                requirements: passwordValidation.error,
            });
        }
        // Check if old and new passwords are the same
        if (oldPassword === newPassword) {
            return res.status(400).json({ error: 'New password must be different from old password' });
        }
        // Get user with password hash
        const { data: user, error: userError } = await supabase_1.default
            .from('users')
            .select('user_id, email, password_hash')
            .eq('user_id', user_id)
            .single();
        if (userError || !user) {
            return res.status(404).json({ error: 'User not found' });
        }
        // Check if user has a password (not Google-only account)
        if (!user.password_hash) {
            return res.status(400).json({ error: 'This account uses Google Sign-In only. Cannot change password.' });
        }
        // Verify old password
        const isPasswordValid = await (0, auth_1.verifyPassword)(oldPassword, user.password_hash);
        if (!isPasswordValid) {
            return res.status(401).json({ error: 'Current password is incorrect' });
        }
        // Hash new password
        const hashedPassword = await (0, auth_1.hashPassword)(newPassword);
        // Update password
        const { error: updateError } = await supabase_1.default
            .from('users')
            .update({ password_hash: hashedPassword, updated_at: new Date().toISOString() })
            .eq('user_id', user_id);
        if (updateError) {
            console.error('Password change error:', updateError);
            return res.status(500).json({ error: 'Failed to change password' });
        }
        // Invalidate all refresh tokens for this user (force re-login everywhere)
        await supabase_1.default
            .from('refresh_tokens')
            .delete()
            .eq('user_id', user_id);
        void audit_1.AuditService.logActivity(user_id, req.user?.role, 'PASSWORD_CHANGED', {
            details: { email: user.email },
            ip: clientIp(req),
        });
        res.json({
            success: true,
            message: 'Password changed successfully. Please log in again.',
        });
    }
    catch (error) {
        console.error('Change password error:', error);
        res.status(500).json({ error: 'Failed to change password' });
    }
});
/**
 * POST /api/auth/deactivate-account
 * Deactivate user account (soft delete, set is_active = false)
 * Protected: authMiddleware
 * Optional Body: { password } - confirm with password for extra security
 */
router.post('/deactivate-account', auth_2.authMiddleware, async (req, res) => {
    try {
        const { password } = req.body;
        const user_id = req.user?.user_id;
        if (!user_id) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        // Get user details
        const { data: user, error: userError } = await supabase_1.default
            .from('users')
            .select('user_id, email, password_hash, google_id')
            .eq('user_id', user_id)
            .single();
        if (userError || !user) {
            return res.status(404).json({ error: 'User not found' });
        }
        // If user has a password, verify it for security
        if (user.password_hash && password) {
            const isPasswordValid = await (0, auth_1.verifyPassword)(password, user.password_hash);
            if (!isPasswordValid) {
                return res.status(401).json({ error: 'Password is incorrect' });
            }
        }
        // Deactivate account (soft delete)
        const { error: updateError } = await supabase_1.default
            .from('users')
            .update({
            is_active: false,
            updated_at: new Date().toISOString(),
        })
            .eq('user_id', user_id);
        if (updateError) {
            console.error('Account deactivation error:', updateError);
            return res.status(500).json({ error: 'Failed to deactivate account' });
        }
        // Invalidate all refresh tokens
        await supabase_1.default
            .from('refresh_tokens')
            .delete()
            .eq('user_id', user_id);
        void audit_1.AuditService.logActivity(user_id, req.user?.role, 'ACCOUNT_DEACTIVATED', {
            details: { email: user.email },
            ip: clientIp(req),
            severity: 'warning',
        });
        res.json({
            success: true,
            message: 'Account deactivated successfully. You have been logged out.',
        });
    }
    catch (error) {
        console.error('Account deactivation error:', error);
        res.status(500).json({ error: 'Failed to deactivate account' });
    }
});
/**
 * GET /api/auth/profile
 * Fetch user profile. Auto-creates a basic profile if one doesn't exist.
 */
router.get('/profile', auth_2.authMiddleware, async (req, res) => {
    try {
        const { user_id, email, role } = req.user;
        let profile = null;
        if (role === 'customer') {
            const { data, error } = await supabase_1.default.from('customer_profile').select('*').eq('user_id', user_id).maybeSingle();
            if (error && error.code !== 'PGRST116')
                throw error;
            profile = data;
            if (profile) {
                // Alias database fields to photo_url for mobile compatibility
                profile.photo_url = profile.profile_image_url || profile.profile_picture;
            }
            if (!profile) {
                const { data: newProfile, error: insertError } = await supabase_1.default
                    .from('customer_profile')
                    .insert([{ user_id, full_name: email.split('@')[0] }])
                    .select()
                    .single();
                if (insertError)
                    throw insertError;
                profile = newProfile;
            }
        }
        else if (role === 'owner') {
            const { data, error } = await supabase_1.default.from('owner_profile').select('*').eq('user_id', user_id).maybeSingle();
            if (error && error.code !== 'PGRST116')
                throw error;
            profile = data;
            if (profile) {
                // Alias database fields to photo_url for mobile compatibility
                profile.photo_url = profile.profile_image_url || profile.profile_picture;
            }
            if (!profile) {
                const { data: newProfile, error: insertError } = await supabase_1.default
                    .from('owner_profile')
                    .insert([{ user_id, full_name: email.split('@')[0], registration_status: 'pending' }])
                    .select()
                    .single();
                if (insertError)
                    throw insertError;
                profile = newProfile;
            }
        }
        if (profile) {
            profile.photo_url = profile.photo_url || profile.profile_image_url || profile.profile_picture || null;
            profile.email = email;
            profile.role = role;
        }
        res.json({ success: true, profile: profile ?? { email, role } });
    }
    catch (error) {
        console.error('Profile fetch error:', error);
        res.status(500).json({ error: error.message || 'Failed to fetch profile' });
    }
});
exports.default = router;
//# sourceMappingURL=auth.js.map