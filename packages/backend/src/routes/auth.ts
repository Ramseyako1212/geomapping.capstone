import express, { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import supabase from '../config/supabase';
import {
  MAX_PHOTO_UPLOAD_BYTES,
  getGoogleOAuthRedirectUriForHost,
  getGoogleWebClientId,
  isAllowedGoogleRedirectUri,
} from '../config/env';
import {
  hashPassword,
  verifyPassword,
  generateToken,
  generateRefreshToken,
  generateVerificationToken,
  generateResetToken,
  verifyVerificationToken,
  verifyResetToken,
  passwordHashFingerprint,
  validateEmail,
  validatePassword,
  verifyRefreshToken,
} from '../utils/auth';
import { authMiddleware } from '../middleware/auth';
import {
  rateLimitLogin,
  rateLimitRegister,
  recordRegisterRateLimitFailure,
  recordLoginRateLimitFailure,
  rateLimitPasswordReset,
  rateLimitEmailCheck,
  rateLimitGoogleLogin,
} from '../middleware/rateLimit';
import { SystemSettingsService } from '../services/system-settings';
import { OAuth2Client } from 'google-auth-library';
import { sendEmail, emailTemplates, emailConfig, isEmailConfigured } from '../config/email';
import {
  buildPasswordResetLink,
  isMissingRelationError,
} from '../utils/password-reset';
import { validateRequest } from '../middleware/validation';
import { RegisterEmailSchema, LoginEmailSchema, ProfilePhotoUploadSchema } from '../validators/schemas';
import { AuditService, toActorRole } from '../services/audit';
import { normalizePhilippinePhone } from '../utils/phone';
import {
  extensionForMime,
  latestProfilePhotoUrl,
  parseBase64Image,
  uploadToDocumentsBucket,
} from '../utils/image-storage';

const router = Router();
const profilePhotoUploadParser = express.json({ limit: '28mb' });

const clientIp = (req: Request) =>
  (req.headers['x-forwarded-for']?.toString().split(',')[0] || req.socket.remoteAddress || '').trim() || undefined;

// Initialize Google OAuth Client (Android / server default)
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() || '';
/** Web OAuth client — must match Flutter PWA `index.html` + redirect flow */
const GOOGLE_WEB_CLIENT_ID = getGoogleWebClientId();
const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID);

/** Maps Supabase user insert failures to client-friendly API errors. */
function respondUserInsertError(res: Response, insertError: { code?: string; message?: string }) {
  recordRegisterRateLimitFailure(res);
  if (insertError.code === '23505') {
    return res.status(409).json({ message: 'Email already registered' });
  }
  const detail = String(insertError.message || '');
  if (detail.includes('auth_check')) {
    return res.status(503).json({
      message:
        'Email sign-up is not enabled on the database yet. Please use Google Sign-In or ask an admin to run the auth_check migration.',
      error: 'auth_check',
    });
  }
  return null;
}

type EmailVerificationTokenRecord = {
  verification_token_id: string;
  user_id: string;
  token: string;
  email: string;
  expires_at: string;
  verified_at: string | null;
};

async function findEmailVerificationToken(token: string): Promise<EmailVerificationTokenRecord | null> {
  const trimmed = token.trim();
  const { data, error } = await supabase
    .from('email_verification_tokens')
    .select('*')
    .eq('token', trimmed)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') {
    throw error;
  }

  return data;
}

async function completeEmailVerification(tokenRecord: EmailVerificationTokenRecord) {
  if (new Date(tokenRecord.expires_at) < new Date()) {
    return { ok: false as const, status: 400, error: 'Verification token has expired' };
  }

  if (tokenRecord.verified_at) {
    return { ok: true as const, alreadyVerified: true };
  }

  const { error: updateError } = await supabase
    .from('users')
    .update({ is_email_verified: true })
    .eq('user_id', tokenRecord.user_id);

  if (updateError) throw updateError;

  const { error: tokenUpdateError } = await supabase
    .from('email_verification_tokens')
    .update({ verified_at: new Date().toISOString() })
    .eq('verification_token_id', tokenRecord.verification_token_id);

  if (tokenUpdateError) {
    console.warn('Failed to mark token as used:', tokenUpdateError);
  }

  return { ok: true as const, alreadyVerified: false };
}

type LinkedProfiles = { has_customer: boolean; has_owner: boolean };

async function getLinkedProfiles(userId: string): Promise<LinkedProfiles> {
  const [{ data: customer }, { data: owner }] = await Promise.all([
    supabase.from('customer_profile').select('user_id').eq('user_id', userId).maybeSingle(),
    supabase.from('owner_profile').select('user_id').eq('user_id', userId).maybeSingle(),
  ]);
  return {
    has_customer: !!customer,
    has_owner: !!owner,
  };
}

function deriveClearance(linked: LinkedProfiles): string {
  if (linked.has_customer && linked.has_owner) return 'owner/customer';
  if (linked.has_owner) return 'owner';
  if (linked.has_customer) return 'customer';
  return 'none';
}

/** Ensure customer_profile / owner_profile exists for the given role. */
async function ensureRoleProfile(
  userId: string,
  email: string,
  role: 'customer' | 'owner',
): Promise<{ needsProfileSetup: boolean }> {
  const displayName = email.split('@')[0];
  let needsProfileSetup = false;

  if (role === 'customer') {
    const { data: profile } = await supabase
      .from('customer_profile')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (!profile) {
      needsProfileSetup = true;
      await supabase.from('customer_profile').insert({
        user_id: userId,
        full_name: displayName,
        date_registered: new Date().toISOString(),
      });
    }
  } else {
    const { data: profile } = await supabase
      .from('owner_profile')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (!profile) {
      needsProfileSetup = true;
      await supabase.from('owner_profile').insert({
        user_id: userId,
        full_name: displayName,
        registration_status: 'pending',
        date_registered: new Date().toISOString(),
      });
    }
  }

  return { needsProfileSetup };
}

async function setActiveRole(userId: string, role: 'customer' | 'owner' | 'admin'): Promise<void> {
  await supabase.from('users').update({ role }).eq('user_id', userId);
}

async function issueAuthTokens(user: { user_id: string; email: string }, role: string) {
  const token = generateToken({
    user_id: user.user_id,
    email: user.email,
    role,
  });
  const refreshToken = generateRefreshToken({
    user_id: user.user_id,
    email: user.email,
    role,
  });
  const refreshTokenExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await supabase.from('refresh_tokens').insert([
    {
      user_id: user.user_id,
      token: refreshToken,
      expires_at: refreshTokenExpiry.toISOString(),
    },
  ]);
  return { token, refreshToken };
}


/** Apply optional customer/owner role for email login (same idea as Google login). */
async function applyRequestedLoginRole(
  userId: string,
  email: string,
  currentRole: string,
  requestedRole?: string,
): Promise<{ finalRole: string; needsProfileSetup: boolean; linked_profiles: LinkedProfiles }> {
  let finalRole = currentRole;
  let needsProfileSetup = false;

  if (requestedRole && ['customer', 'owner'].includes(requestedRole)) {
    finalRole = requestedRole;
    if (requestedRole !== currentRole) {
      await setActiveRole(userId, requestedRole as 'customer' | 'owner');
    }
    const ensured = await ensureRoleProfile(
      userId,
      email,
      requestedRole as 'customer' | 'owner',
    );
    needsProfileSetup = ensured.needsProfileSetup;
  }

  const linked_profiles = await getLinkedProfiles(userId);
  return { finalRole, needsProfileSetup, linked_profiles };
}

/** Link an additional role onto an existing account (register with same email). */
async function linkRoleForExistingUser(
  user: { user_id: string; email: string; role: string },
  requestedRole: 'customer' | 'owner',
): Promise<{ finalRole: string; needsProfileSetup: boolean; linked_profiles: LinkedProfiles; roleLinked: boolean }> {
  const linkedBefore = await getLinkedProfiles(user.user_id);
  const hadRole =
    requestedRole === 'customer' ? linkedBefore.has_customer : linkedBefore.has_owner;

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
router.get('/check-email', rateLimitEmailCheck, async (req: Request, res: Response) => {
  try {
    const { email } = req.query;

    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email parameter required' });
    }

    if (!validateEmail(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Check if email exists
    const { data: existingUser, error } = await supabase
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
  } catch (error: any) {
    console.error('Check email error:', error);
    res.status(500).json({ error: 'Failed to check email' });
  }
});

/**
 * GET /api/auth/google-web-config
 * Public PWA helper: GIS client_id and same-origin redirect fallback.
 */
router.get('/google-web-config', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    client_id: GOOGLE_WEB_CLIENT_ID,
    redirect_uri: getGoogleOAuthRedirectUriForHost(String(req.hostname || '')),
    mode: 'gis',
  });
});

/**
 * POST /api/auth/google-oauth-exchange
 * PWA redirect flow: exchange authorization code for id_token (requires GOOGLE_CLIENT_SECRET).
 * Body: { code, redirect_uri }
 */
router.post('/google-oauth-exchange', rateLimitGoogleLogin, async (req: Request, res: Response) => {
  try {
    const { code, redirect_uri } = req.body;
    if (!code || typeof code !== 'string') {
      return res.status(400).json({ error: 'Authorization code required' });
    }
    if (!redirect_uri || typeof redirect_uri !== 'string') {
      return res.status(400).json({ error: 'redirect_uri required' });
    }
    if (!isAllowedGoogleRedirectUri(redirect_uri)) {
      return res.status(400).json({ error: 'redirect_uri is not allowed' });
    }

    const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!secret || !GOOGLE_WEB_CLIENT_ID) {
      return res.status(503).json({
        error:
          'Web Google sign-in is not configured. Add GOOGLE_CLIENT_SECRET to packages/backend/.env (from the Web OAuth client in Google Cloud Console).',
      });
    }

    const client = new OAuth2Client(GOOGLE_WEB_CLIENT_ID, secret, redirect_uri);
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) {
      return res.status(401).json({ error: 'Google did not return an ID token' });
    }

    return res.json({ id_token: tokens.id_token });
  } catch (error: any) {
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
router.post('/google-login', rateLimitGoogleLogin, async (req: Request, res: Response) => {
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
          GOOGLE_WEB_CLIENT_ID,
          '795576483722-g733gnnvaoi0lad56u2bb4vgco7ag4n4.apps.googleusercontent.com',
        ].filter(Boolean),
      });
      payload = ticket.getPayload();
    } catch (verifyError: any) {
      console.warn('ID Token verification failed, trying access token info:', verifyError.message);

      // Fallback: If it's an access token instead of an ID token (common with useGoogleLogin)
      try {
        const userInfoResponse = await fetch(`https://www.googleapis.com/oauth2/v3/userinfo?access_token=${id_token}`);
        if (!userInfoResponse.ok) {
          throw new Error('Failed to fetch user info with access token');
        }
        payload = await userInfoResponse.json();
      } catch (accessTokenError: any) {
        console.error('❌ [Google Login] Token verification failed entirely:', accessTokenError.message);
        return res.status(401).json({ error: 'Invalid or expired Google token' });
      }
    }

    if (!payload) {
      console.error('❌ [Google Login] Unable to retrieve token payload');
      return res.status(401).json({ error: 'Unable to retrieve token payload' });
    }

    const email = (payload as any).email?.toLowerCase();
    const google_id = (payload as any).sub; // Subject ID from Google
    const full_name = (payload as any).name || '';

    console.log(`🔍 [Google Login] Verified user: ${email} (ID: ${google_id})`);

    if (!email) {
      return res.status(400).json({ error: 'Email not found in token' });
    }

    // Check if user exists (check by email OR google_id)
    const { data: existingUser, error: selectError } = await supabase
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
        void AuditService.logActivity(existingUser.user_id, existingUser.role, 'LOGIN_FAILED', {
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

      // Same email = same account. Link Google onto an existing password account
      // so the user can sign in with either method (never create a second row).
      if (!existingUser.google_id && existingUser.email?.toLowerCase() === String(email).toLowerCase()) {
        console.log('Linking existing email account to Google ID');
        const { error: linkErr } = await supabase
          .from('users')
          .update({
            google_id,
            is_email_verified: true,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', existingUser.user_id);
        if (linkErr) {
          console.error('Google account link failed:', linkErr);
          // Still allow login by email match; google_id may already be unique-conflicted.
          if (linkErr.code === '23505') {
            return res.status(409).json({
              error: 'This Google account is already linked to another WashQueue user.',
            });
          }
        } else {
          existingUser.google_id = google_id;
          existingUser.is_email_verified = true;
        }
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
      } else {
        // Ensure profile for current role exists
        if (finalRole === 'customer' || finalRole === 'owner') {
          const ensured = await ensureRoleProfile(
            existingUser.user_id,
            email,
            finalRole as 'customer' | 'owner',
          );
          needsProfileSetup = ensured.needsProfileSetup;
        }
      }

      const linked_profiles = await getLinkedProfiles(existingUser.user_id);
      
      // Generate tokens for existing user
      const { token, refreshToken } = await issueAuthTokens(
        { user_id: existingUser.user_id, email: existingUser.email },
        finalRole,
      );

      void AuditService.logActivity(existingUser.user_id, finalRole, 'LOGIN_SUCCESS', {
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

    const { data: newUser, error: insertError } = await supabase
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
        await supabase.from('customer_profile').insert({
          user_id: newUser.user_id,
          full_name: full_name || email.split('@')[0],
        });
      } else if (newUser.role === 'owner') {
        await supabase.from('owner_profile').insert({
          user_id: newUser.user_id,
          full_name: full_name || email.split('@')[0],
          registration_status: 'pending',
        });
      }
    } catch (profileError) {
      console.error('Error creating profile during Google login:', profileError);
      // Continue anyway - profile can be created later
    }

    const { token, refreshToken } = await issueAuthTokens(
      { user_id: newUser.user_id, email: newUser.email },
      newUser.role,
    );

    const linked_profiles = await getLinkedProfiles(newUser.user_id);

    void AuditService.logActivity(newUser.user_id, newUser.role, 'ACCOUNT_REGISTERED', {
      details: { email: newUser.email, method: 'google', role: newUser.role },
      ip: clientIp(req),
    });
    void AuditService.logActivity(newUser.user_id, newUser.role, 'LOGIN_SUCCESS', {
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
  } catch (error: any) {
    console.error('Google login error:', error);
    res.status(400).json({ error: error.message || 'Google login failed' });
  }
});

/**
 * POST /api/auth/email-register
 * Register with email and password
 * Body: { email, password, full_name }
 */
router.post('/email-register', rateLimitRegister, validateRequest(RegisterEmailSchema), async (req: Request, res: Response) => {
  try {
    const { email, password, full_name } = req.body;

    const emailLower = email.toLowerCase().trim();

    // Validate email format
    if (!validateEmail(emailLower)) {
      recordRegisterRateLimitFailure(res);
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Validate password strength
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      recordRegisterRateLimitFailure(res);
      return res.status(400).json({ error: passwordValidation.error });
    }

    // Validate full name
    if (full_name.trim().length < 2) {
      recordRegisterRateLimitFailure(res);
      return res.status(400).json({ error: 'Full name must be at least 2 characters' });
    }

    // Check if email already exists
    const { data: existingUser, error: selectError } = await supabase
      .from('users')
      .select('user_id')
      .eq('email', emailLower)
      .maybeSingle();

    if (selectError && selectError.code !== 'PGRST116') {
      throw selectError;
    }

    if (existingUser) {
      recordRegisterRateLimitFailure(res);
      return res.status(409).json({ error: 'Email already registered. Please log in.' });
    }

    // Hash password
    const password_hash = await hashPassword(password);

    // Create new user (email not yet verified)
    const { data: newUser, error: insertError } = await supabase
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
      if (mapped) return mapped;
      if (insertError.code === '23505') { // Unique constraint violation
        recordRegisterRateLimitFailure(res);
        return res.status(409).json({ error: 'Email already registered' });
      }
      throw insertError;
    }

    const { error: profileError } = await supabase.from('customer_profile').insert({
      user_id: newUser.user_id,
      full_name: full_name.trim(),
      date_registered: new Date().toISOString(),
    });

    if (profileError) {
      console.error('Customer profile creation error:', profileError);
      await supabase.from('users').delete().eq('user_id', newUser.user_id);
      throw profileError;
    }

    // Generate verification token (24 hour expiry)
    const verificationToken = generateVerificationToken(emailLower);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    // Store verification token in database
    const { error: tokenError } = await supabase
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

    const verificationLink = `${emailConfig.frontendUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(emailLower)}`;

    const emailTemplate = emailTemplates.verificationEmail(verificationLink, verificationToken);
    const emailSent = await sendEmail(emailLower, emailTemplate.subject, emailTemplate.html, emailTemplate.text);

    if (!emailSent) {
      console.warn('Verification email failed to send, but registration continues');
    }

    void AuditService.logActivity(newUser.user_id, 'customer', 'ACCOUNT_REGISTERED', {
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
  } catch (error: any) {
    console.error('Email register error:', error);
    recordRegisterRateLimitFailure(res);
    res.status(400).json({ error: error.message || 'Registration failed' });
  }
});

/**
 * POST /api/auth/email-login
 * Login with email and password
 * Body: { email, password }
 */
router.post('/email-login', rateLimitLogin, validateRequest(LoginEmailSchema), async (req: Request, res: Response) => {
  try {
    const { email, password, role } = req.body;

    const emailLower = email.toLowerCase().trim();

    // Find user by email
    const { data: user, error: selectError } = await supabase
      .from('users')
      .select('*')
      .eq('email', emailLower)
      .maybeSingle();

    if (selectError) {
      console.error('Database error:', selectError);
      throw selectError;
    }

    if (!user) {
      recordLoginRateLimitFailure(res);
      void AuditService.log({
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
      recordLoginRateLimitFailure(res);
      void AuditService.log({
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
    const passwordValid = await verifyPassword(password, user.password_hash);
    if (!passwordValid) {
      recordLoginRateLimitFailure(res);
      void AuditService.log({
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
      void AuditService.log({
        action_type: 'LOGIN_FAILED',
        actor_id: user.user_id,
        actor_role: 'system',
        details: { reason: 'account_deactivated', email: emailLower },
        severity: 'critical',
        ip_address: clientIp(req),
      });
      return res.status(401).json({ error: 'Account has been deactivated' });
    }

    // Admin accounts stay admin; customer/owner may request role switch on same email.
    let finalRole = user.role as string;
    let needsProfileSetup = false;
    let linked_profiles = await getLinkedProfiles(user.user_id);

    if (user.role === 'admin') {
      if (role && role !== 'admin') {
        return res.status(403).json({ error: 'Admin accounts cannot switch to customer or owner' });
      }
      finalRole = 'admin';
    } else if (role === 'admin') {
      return res.status(403).json({ error: 'Cannot elevate to admin via login' });
    } else {
      const applied = await applyRequestedLoginRole(
        user.user_id,
        user.email,
        user.role,
        role,
      );
      finalRole = applied.finalRole;
      needsProfileSetup = applied.needsProfileSetup;
      linked_profiles = applied.linked_profiles;
    }

    const { token, refreshToken } = await issueAuthTokens(
      { user_id: user.user_id, email: user.email },
      finalRole,
    );

    void AuditService.log({
      action_type: 'LOGIN_SUCCESS',
      actor_id: user.user_id,
      actor_role: finalRole as 'admin' | 'owner' | 'customer' | 'system',
      details: { email: user.email, method: 'email', requested_role: role || null },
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
        role: finalRole,
        is_active: user.is_active,
      },
      needsProfileSetup,
      linked_profiles,
      active_role: finalRole,
      clearance: user.role === 'admin' ? 'admin' : deriveClearance(linked_profiles),
    });
  } catch (error: any) {
    console.error('Email login error:', error);
    res.status(401).json({ error: error.message || 'Login failed' });
  }
});

/**
 * GET /api/auth/status
 * Check system maintenance status
 */
router.get('/status', async (req: Request, res: Response) => {
  try {
    const status = await SystemSettingsService.getMaintenanceStatus();
    if (status.enabled) {
      return res.status(503).json({
        maintenance: true,
        message: status.message
      });
    }
    res.json({ maintenance: false });
  } catch (error) {
    res.status(500).json({ error: 'Failed to check status' });
  }
});

/**
 * POST /api/auth/register
 * Backward-compatible mobile endpoint
 * Body: { email, password, role: 'customer' | 'owner' }
 * Returns: { user, token, refreshToken }
 */
router.post('/register', rateLimitRegister, async (req: Request, res: Response) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      recordRegisterRateLimitFailure(res);
      return res.status(400).json({ message: 'Email and password required' });
    }

    const selectedRole = role || 'customer';
    if (!['customer', 'owner'].includes(selectedRole)) {
      recordRegisterRateLimitFailure(res);
      return res.status(400).json({ message: 'Invalid role. Must be customer or owner.' });
    }

    const emailLower = String(email).toLowerCase().trim();

    if (!validateEmail(emailLower)) {
      recordRegisterRateLimitFailure(res);
      return res.status(400).json({ message: 'Invalid email format' });
    }

    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      recordRegisterRateLimitFailure(res);
      return res.status(400).json({ message: passwordValidation.error || 'Invalid password' });
    }

    const { data: existingUser, error: existingUserError } = await supabase
      .from('users')
      .select('user_id, email, role, password_hash, google_id, is_active')
      .eq('email', emailLower)
      .maybeSingle();

    if (existingUserError && existingUserError.code !== 'PGRST116') {
      throw existingUserError;
    }

    if (existingUser) {
      if (!existingUser.is_active) {
        recordRegisterRateLimitFailure(res);
        return res.status(403).json({ message: 'Account has been deactivated' });
      }
      if (!existingUser.password_hash) {
        recordRegisterRateLimitFailure(res);
        return res.status(409).json({
          message: 'This email uses Google Sign-In. Sign in with Google to add another role.',
        });
      }
      const passwordValid = await verifyPassword(password, existingUser.password_hash);
      if (!passwordValid) {
        recordRegisterRateLimitFailure(res);
        return res.status(401).json({ message: 'Email already registered. Use your existing password to add this role.' });
      }

      const { finalRole, needsProfileSetup, linked_profiles, roleLinked } = await linkRoleForExistingUser(
        existingUser,
        selectedRole as 'customer' | 'owner',
      );

      const { token, refreshToken } = await issueAuthTokens(
        { user_id: existingUser.user_id, email: existingUser.email },
        finalRole,
      );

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

    const password_hash = await hashPassword(password);

    const { data: newUser, error: insertError } = await supabase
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
      if (mapped) return mapped;
      if (insertError.code === '23505') {
        recordRegisterRateLimitFailure(res);
        return res.status(409).json({ message: 'Email already registered' });
      }
      throw insertError;
    }

    // Create role profile record immediately
    if (selectedRole === 'customer') {
      const { error: customerProfileError } = await supabase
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
    } else {
      const { error: ownerProfileError } = await supabase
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

    const { token, refreshToken } = await issueAuthTokens(
      { user_id: newUser.user_id, email: newUser.email },
      newUser.role,
    );

    const linked_profiles = await getLinkedProfiles(newUser.user_id);

    void AuditService.logActivity(newUser.user_id, newUser.role, 'ACCOUNT_REGISTERED', {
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
  } catch (error: any) {
    console.error('Mobile register error:', error);
    recordRegisterRateLimitFailure(res);
    res.status(400).json({ message: error.message || 'Registration failed' });
  }
});

/**
 * POST /api/auth/login
 * Backward-compatible mobile endpoint
 * Body: { email, password, role?: 'customer' | 'owner' }
 */
router.post('/login', rateLimitLogin, async (req: Request, res: Response) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password required' });
    }

    if (role && !['customer', 'owner'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role. Must be customer or owner.' });
    }

    const emailLower = String(email).toLowerCase().trim();

    const { data: user, error: selectError } = await supabase
      .from('users')
      .select('*')
      .eq('email', emailLower)
      .maybeSingle();

    if (selectError) {
      throw selectError;
    }

    if (!user) {
      recordLoginRateLimitFailure(res);
      void AuditService.logActivity(emailLower, 'system', 'LOGIN_FAILED', {
        details: { reason: 'unknown_email', email: emailLower, method: 'email' },
        ip: clientIp(req),
        severity: 'warning',
      });
      return res.status(401).json({ message: 'Email or password incorrect' });
    }

    if (!user.password_hash) {
      recordLoginRateLimitFailure(res);
      void AuditService.logActivity(user.user_id, user.role, 'LOGIN_FAILED', {
        details: { reason: 'wrong_provider', email: emailLower, method: 'email' },
        ip: clientIp(req),
        severity: 'warning',
      });
      return res.status(401).json({
        message: 'This account uses Google Sign-In. Tap "Sign in with Google" instead.',
      });
    }

    const passwordValid = await verifyPassword(password, user.password_hash);
    if (!passwordValid) {
      recordLoginRateLimitFailure(res);
      void AuditService.logActivity(user.user_id, user.role, 'LOGIN_FAILED', {
        details: { reason: 'bad_password', email: emailLower, method: 'email' },
        ip: clientIp(req),
        severity: 'warning',
      });
      return res.status(401).json({ message: 'Email or password incorrect' });
    }

    if (!user.is_active) {
      recordLoginRateLimitFailure(res);
      void AuditService.logActivity(user.user_id, user.role, 'LOGIN_FAILED', {
        details: { reason: 'account_deactivated', email: emailLower, method: 'email' },
        ip: clientIp(req),
        severity: 'critical',
      });
      return res.status(401).json({ message: 'Account has been deactivated' });
    }

    const { finalRole, needsProfileSetup, linked_profiles } = await applyRequestedLoginRole(
      user.user_id,
      user.email,
      user.role,
      role,
    );

    const { token, refreshToken } = await issueAuthTokens(
      { user_id: user.user_id, email: user.email },
      finalRole,
    );

    void AuditService.logActivity(user.user_id, finalRole, 'LOGIN_SUCCESS', {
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
  } catch (error: any) {
    console.error('Mobile login error:', error);
    recordLoginRateLimitFailure(res);
    res.status(401).json({ message: error.message || 'Login failed' });
  }
});

/**
 * POST /api/auth/verify-email
 * Verify email with token
 * Body: { token }
 */
router.post('/verify-email', async (req: Request, res: Response) => {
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

    void AuditService.logActivity(tokenRecord.user_id, 'customer', 'EMAIL_VERIFIED', {
      details: { email: tokenRecord.email },
      ip: clientIp(req),
    });

    res.json({
      success: true,
      message: 'Email verified successfully',
      nextStep: 'select-role',
    });
  } catch (error: any) {
    console.error('Email verification error:', error);
    res.status(400).json({ error: error.message || 'Verification failed' });
  }
});

/**
 * GET /api/auth/verify-email-link/:token
 * Verify email from click link in email
 * For email links, returns success or error
 */
router.get('/verify-email-link/:token', async (req: Request, res: Response) => {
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

    void AuditService.logActivity(tokenRecord.user_id, 'customer', 'EMAIL_VERIFIED', {
      details: { email: tokenRecord.email, method: 'link' },
      ip: clientIp(req),
    });

    res.json({
      success: true,
      message: 'Email verified successfully',
    });
  } catch (error: any) {
    console.error('Email verification link error:', error);
    res.status(400).json({ error: error.message || 'Verification failed' });
  }
});

/**
 * POST /api/auth/resend-verification
 * Resend verification email
 * Body: { email }
 */
router.post('/resend-verification', async (req: Request, res: Response) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email required' });
    }

    const emailLower = email.toLowerCase().trim();

    // Find user
    const { data: user, error: userError } = await supabase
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
    const verificationToken = generateVerificationToken(emailLower);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // Delete old tokens
    await supabase
      .from('email_verification_tokens')
      .delete()
      .eq('user_id', user.user_id);

    // Store new token
    const { error: tokenError } = await supabase
      .from('email_verification_tokens')
      .insert([
        {
          user_id: user.user_id,
          token: verificationToken,
          email: emailLower,
          expires_at: expiresAt.toISOString(),
        },
      ]);

    if (tokenError) throw tokenError;

    // Send email
    const verificationLink = `${emailConfig.frontendUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(emailLower)}`;
    const emailTemplate = emailTemplates.verificationEmail(verificationLink, verificationToken);
    await sendEmail(emailLower, emailTemplate.subject, emailTemplate.html, emailTemplate.text);

    res.json({
      success: true,
      message: 'Verification email resent',
      verification_code: verificationToken,
    });
  } catch (error: any) {
    console.error('Resend verification error:', error);
    res.status(400).json({ error: error.message || 'Resend failed' });
  }
});

async function persistPasswordResetToken(userId: string, token: string, expiresAt: Date): Promise<void> {
  try {
    await supabase.from('password_reset_tokens').delete().eq('user_id', userId).is('used_at', null);
    const { error } = await supabase.from('password_reset_tokens').insert([
      {
        user_id: userId,
        token,
        expires_at: expiresAt.toISOString(),
      },
    ]);
    if (!error) return;
    if (isMissingRelationError(error)) {
      console.warn('[forgot-password] password_reset_tokens table missing; using signed email token only');
      return;
    }
    console.warn('[forgot-password] Could not persist reset token:', error.message);
  } catch (error: any) {
    if (isMissingRelationError(error)) {
      console.warn('[forgot-password] password_reset_tokens table missing; using signed email token only');
      return;
    }
    console.warn('[forgot-password] Could not persist reset token:', error?.message || error);
  }
}

async function lookupStoredPasswordResetToken(token: string): Promise<{
  user_id: string;
  expires_at: string;
  used_at: string | null;
  reset_token_id?: string;
} | null> {
  try {
    const { data, error } = await supabase
      .from('password_reset_tokens')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    if (error && error.code !== 'PGRST116') {
      if (isMissingRelationError(error)) return null;
      throw error;
    }
    return data || null;
  } catch (error: any) {
    if (isMissingRelationError(error)) return null;
    throw error;
  }
}

async function markStoredPasswordResetTokenUsed(resetTokenId?: string): Promise<void> {
  if (!resetTokenId) return;
  try {
    const { error } = await supabase
      .from('password_reset_tokens')
      .update({ used_at: new Date().toISOString() })
      .eq('reset_token_id', resetTokenId);
    if (error && !isMissingRelationError(error)) {
      console.warn('Failed to mark reset token as used:', error);
    }
  } catch (error: any) {
    if (!isMissingRelationError(error)) {
      console.warn('Failed to mark reset token as used:', error?.message || error);
    }
  }
}

/**
 * POST /api/auth/forgot-password
 * Request password reset email
 * Body: { email, app, redirect_base }
 */
router.post('/forgot-password', rateLimitPasswordReset, async (req: Request, res: Response) => {
  try {
    const { email, app, redirect_base: redirectBaseRaw } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email required' });
    }

    const emailLower = email.toLowerCase().trim();
    const appTarget =
      typeof app === 'string' ? app.toLowerCase().trim() : '';

    // Find user
    const { data: user, error: userError } = await supabase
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

    // Signed JWT is the source of truth so missing DB tables cannot 400 this flow.
    const resetToken = generateResetToken(emailLower, {
      userId: user.user_id,
      pwdFp: passwordHashFingerprint(user.password_hash),
    });
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await persistPasswordResetToken(user.user_id, resetToken, expiresAt);

    const resetLink = buildPasswordResetLink({
      token: resetToken,
      app: appTarget,
      redirectBase: typeof redirectBaseRaw === 'string' ? redirectBaseRaw : null,
      frontendUrl: emailConfig.frontendUrl,
      adminUrl: process.env.ADMIN_URL || 'https://washqueue-admin.fly.dev',
    });
    const emailTemplate = emailTemplates.resetPasswordEmail(resetLink);
    const emailSent = await sendEmail(
      emailLower,
      emailTemplate.subject,
      emailTemplate.html,
      emailTemplate.text,
    );

    if (!emailSent) {
      console.error(
        '[forgot-password] Email send failed.',
        isEmailConfigured() ? 'SMTP rejected the message.' : 'SMTP is not configured.',
      );
    }

    void AuditService.log({
      action_type: 'PASSWORD_RESET_REQUESTED',
      actor_id: user.user_id,
      actor_role: toActorRole(user.role),
      details: { email: emailLower, app: appTarget || null, email_sent: emailSent },
      severity: 'warning',
      ip_address: clientIp(req),
    });

    const payload: Record<string, unknown> = {
      success: true,
      message: 'If account exists, password reset email sent',
    };

    // Local/dev only: surface the link when SMTP is not configured yet
    if (!emailSent && process.env.NODE_ENV !== 'production') {
      payload.dev_reset_link = resetLink;
      payload.warning = 'Email was not sent (check SMTP settings). Use the link below in development.';
    }

    res.json(payload);
  } catch (error: any) {
    console.error('Forgot password error:', error);
    res.status(400).json({ error: error.message || 'Password reset request failed' });
  }
});

/**
 * POST /api/auth/reset-password
 * Reset password with token
 * Body: { token, newPassword, confirmPassword }
 */
router.post('/reset-password', async (req: Request, res: Response) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;

    if (!token || !newPassword || !confirmPassword) {
      return res.status(400).json({ error: 'Token and password required' });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    const passwordValidation = validatePassword(newPassword);
    if (!passwordValidation.valid) {
      return res.status(400).json({ error: passwordValidation.error });
    }

    const claims = verifyResetToken(String(token));
    const stored = claims ? null : await lookupStoredPasswordResetToken(String(token));

    let userId: string | null = null;

    if (claims) {
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('user_id, email, password_hash')
        .eq('email', claims.email.toLowerCase())
        .maybeSingle();
      if (userError && userError.code !== 'PGRST116') throw userError;
      if (!user) {
        return res.status(400).json({ error: 'Invalid reset token' });
      }
      if (claims.pwdFp && passwordHashFingerprint(user.password_hash) !== claims.pwdFp) {
        return res.status(400).json({ error: 'Reset token already used' });
      }
      userId = user.user_id;
    } else if (stored) {
      if (new Date(stored.expires_at) < new Date()) {
        return res.status(400).json({ error: 'Reset token has expired' });
      }
      if (stored.used_at) {
        return res.status(400).json({ error: 'Reset token already used' });
      }
      userId = stored.user_id;
    } else {
      return res.status(400).json({ error: 'Invalid reset token' });
    }

    if (!userId) {
      return res.status(400).json({ error: 'Invalid reset token' });
    }

    const password_hash = await hashPassword(newPassword);
    const { error: updateError } = await supabase
      .from('users')
      .update({ password_hash })
      .eq('user_id', userId);

    if (updateError) throw updateError;

    await markStoredPasswordResetTokenUsed(stored?.reset_token_id);

    await supabase
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', userId);

    void AuditService.log({
      action_type: 'PASSWORD_RESET_COMPLETED',
      actor_id: userId,
      actor_role: 'system',
      details: { reason: 'reset_via_token' },
      severity: 'critical',
      ip_address: clientIp(req),
    });

    res.json({
      success: true,
      message: 'Password reset successfully. Please log in.',
    });
  } catch (error: any) {
    console.error('Reset password error:', error);
    const message = isMissingRelationError(error)
      ? 'Password reset failed'
      : error.message || 'Password reset failed';
    res.status(400).json({ error: message });
  }
});

/**
 * GET /api/auth/reset-password/:token
 * Validate reset token
 * Returns: { valid: boolean }
 */
router.get('/reset-password/:token', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;

    if (!token) {
      return res.status(400).json({ error: 'Token required' });
    }

    const claims = verifyResetToken(String(token));
    if (claims) {
      if (claims.pwdFp) {
        const { data: user, error: userError } = await supabase
          .from('users')
          .select('password_hash')
          .eq('email', claims.email.toLowerCase())
          .maybeSingle();
        if (userError && userError.code !== 'PGRST116') throw userError;
        if (!user || passwordHashFingerprint(user.password_hash) !== claims.pwdFp) {
          return res.json({ valid: false, error: 'Token already used' });
        }
      }
      return res.json({ valid: true });
    }

    const tokenRecord = await lookupStoredPasswordResetToken(String(token));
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
  } catch (error: any) {
    console.error('Validate reset token error:', error);
    if (isMissingRelationError(error)) {
      return res.json({ valid: false, error: 'Invalid token' });
    }
    res.status(400).json({ error: error.message || 'Validation failed' });
  }
});

/**
 * POST /api/auth/refresh-token
 * Refresh JWT token using refresh token
 * Body: { refreshToken } OR Cookie: refresh_token
 */
router.post('/refresh-token', async (req: Request, res: Response) => {
  try {
    const refreshToken = req.body.refreshToken || req.cookies?.refresh_token;

    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token required' });
    }

    // Verify and decode refresh token
    const decoded = verifyRefreshToken(refreshToken);
    if (!decoded) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    // Check if token exists and is not revoked
    const { data: tokenRecord, error: tokenError } = await supabase
      .from('refresh_tokens')
      .select('*')
      .eq('token', refreshToken)
      .maybeSingle();

    if (tokenError) throw tokenError;

    if (!tokenRecord || tokenRecord.revoked_at) {
      return res.status(401).json({ error: 'Token has been revoked' });
    }

    // Check if expired
    if (new Date(tokenRecord.expires_at) < new Date()) {
      return res.status(401).json({ error: 'Refresh token expired' });
    }

    // Get user
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('*')
      .eq('user_id', decoded.user_id)
      .single();

    if (userError || !user) {
      throw new Error('User not found');
    }

    // Generate new JWT
    const newToken = generateToken({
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
  } catch (error: any) {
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
router.post('/select-role', authMiddleware, async (req: Request, res: Response) => {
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

    const { token, refreshToken } = await issueAuthTokens(
      { user_id, email },
      role,
    );

    void AuditService.logActivity(user_id, role, 'ROLE_SELECTED', {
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
  } catch (error: any) {
    console.error('Select role error:', error);
    res.status(400).json({ error: error.message || 'Failed to select role' });
  }
});

/**
 * GET /api/auth/me
 * Get current authenticated user
 * Requires: auth token
 */
router.get('/me', authMiddleware, async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;

    if (!user_id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Get user
    const { data: user, error: userError } = await supabase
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
      const { data: customerProfile } = await supabase
        .from('customer_profile')
        .select('*')
        .eq('user_id', user_id)
        .single();
      profile = customerProfile;
    } else if (user.role === 'owner') {
      const { data: ownerProfile } = await supabase
        .from('owner_profile')
        .select('*')
        .eq('user_id', user_id)
        .single();
      profile = ownerProfile;
    } else if (user.role === 'admin') {
      const { data: adminProfile } = await supabase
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
  } catch (error: any) {
    console.error('Get user error:', error);
    res.status(400).json({ error: error.message || 'Failed to get user' });
  }
});

/**
 * POST /api/auth/logout
 * Logout (clear token on client side)
 */
router.post('/logout', (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Logged out successfully. Please clear token on client side.',
  });
});

/**
 * POST /api/auth/upload-profile-photo
 * Profile photo upload via service role (PWA/mobile — no direct anon storage).
 */
router.post(
  '/upload-profile-photo',
  authMiddleware,
  profilePhotoUploadParser,
  validateRequest(ProfilePhotoUploadSchema),
  async (req: Request, res: Response) => {
    try {
      const user_id = req.user?.user_id;
      if (!user_id) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { image_data, content_type } = req.body;
      const buffer = parseBase64Image(image_data);

      if (buffer.length > MAX_PHOTO_UPLOAD_BYTES) {
        return res.status(400).json({
          error: `Image exceeds maximum size (${MAX_PHOTO_UPLOAD_BYTES / (1024 * 1024)} MB)`,
        });
      }

      const ext = extensionForMime(content_type);
      const objectPath = `profiles/${user_id}/${randomUUID()}.${ext}`;
      const publicUrl = await uploadToDocumentsBucket(objectPath, buffer, content_type);

      res.json({
        success: true,
        photo_url: publicUrl,
      });
    } catch (error: any) {
      console.error('Profile photo upload error:', error);
      res.status(500).json({ error: error.message || 'Failed to upload profile photo' });
    }
  },
);

/**
 * PUT /api/auth/profile
 * Update user profile (full_name, contact_number, profile_picture)
 * Protected: authMiddleware
 */
router.put('/profile', authMiddleware, async (req: Request, res: Response) => {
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

    let storedContact: string | null | undefined = undefined;
    if (normalizedContactNumber !== undefined) {
      if (normalizedContactNumber === null || String(normalizedContactNumber).trim() === '') {
        storedContact = null;
      } else {
        const normalized = normalizePhilippinePhone(String(normalizedContactNumber));
        if (!normalized) {
          return res.status(400).json({
            error: 'Invalid contact number. Use 10-digit Philippine mobile (9XXXXXXXXX).',
          });
        }
        storedContact = normalized;
      }
    }

    // Get user's role to determine which profile table to update
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('role')
      .eq('user_id', user_id)
      .single();

    if (userError || !user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Update the appropriate profile table based on role
    const profile_table = user.role === 'customer' ? 'customer_profile' : 'owner_profile';
    const updateData: any = {};

    if (full_name !== undefined) updateData.full_name = full_name.trim();
    if (storedContact !== undefined) updateData.contact_number = storedContact;
    
    // Support multiple field names for profile images across different tables
    const imageField = user.role === 'customer' ? 'profile_image_url' : 'profile_picture';
    if (req.body.profile_picture !== undefined) updateData[imageField] = req.body.profile_picture;
    if (req.body.photo_url !== undefined) updateData[imageField] = req.body.photo_url;
    if (req.body.profile_image_url !== undefined) updateData[imageField] = req.body.profile_image_url;

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    // Ensure profile row exists, then update (or create if missing)
    const { data: existingProfile, error: existingProfileError } = await supabase
      .from(profile_table)
      .select('user_id')
      .eq('user_id', user_id)
      .maybeSingle();

    if (existingProfileError && existingProfileError.code !== 'PGRST116') {
      console.error('Profile lookup error:', existingProfileError);
      return res.status(500).json({ error: 'Failed to load profile' });
    }

    let updatedProfile: any = null;
    const requestedPhoto =
      (typeof req.body.photo_url === 'string' && req.body.photo_url) ||
      (typeof req.body.profile_picture === 'string' && req.body.profile_picture) ||
      (typeof req.body.profile_image_url === 'string' && req.body.profile_image_url) ||
      null;

    const isMissingPhotoColumn = (error: { code?: string; message?: string } | null) =>
      !!error &&
      (error.code === '42703' ||
        error.code === 'PGRST204' ||
        /profile_picture|profile_image_url/i.test(error.message || ''));

    if (existingProfile) {
      let { data, error: updateError } = await supabase
        .from(profile_table)
        .update(updateData)
        .eq('user_id', user_id)
        .select()
        .single();

      // Live owner_profile rows were created before profile_picture existed.
      // Keep the name/phone save, and keep the uploaded file URL for the client.
      if (updateError && isMissingPhotoColumn(updateError)) {
        const withoutPhoto = { ...updateData };
        delete withoutPhoto.profile_picture;
        delete withoutPhoto.profile_image_url;
        if (Object.keys(withoutPhoto).length === 0) {
          data = existingProfile;
          updateError = null;
        } else {
          const retry = await supabase
            .from(profile_table)
            .update(withoutPhoto)
            .eq('user_id', user_id)
            .select()
            .single();
          data = retry.data;
          updateError = retry.error;
        }
      }

      if (updateError) {
        console.error('Profile update error:', updateError);
        return res.status(500).json({ error: 'Failed to update profile' });
      }
      updatedProfile = data;
    } else {
      const insertData: any = {
        user_id,
        ...updateData,
      };

      if (profile_table === 'owner_profile') {
        insertData.registration_status = insertData.registration_status ?? 'pending';
      }

      let { data, error: insertError } = await supabase
        .from(profile_table)
        .insert([insertData])
        .select()
        .single();

      if (insertError && isMissingPhotoColumn(insertError)) {
        const withoutPhoto = { ...insertData };
        delete withoutPhoto.profile_picture;
        delete withoutPhoto.profile_image_url;
        const retry = await supabase.from(profile_table).insert([withoutPhoto]).select().single();
        data = retry.data;
        insertError = retry.error;
      }

      if (insertError) {
        console.error('Profile insert error:', insertError);
        return res.status(500).json({ error: 'Failed to create profile' });
      }
      updatedProfile = data;
    }

    if (updatedProfile) {
      const storedPhoto = updatedProfile.profile_image_url || updatedProfile.profile_picture || null;
      updatedProfile.photo_url =
        storedPhoto ||
        requestedPhoto ||
        (await latestProfilePhotoUrl(user_id));
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      profile: updatedProfile,
    });
  } catch (error: any) {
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
router.put('/change-password', authMiddleware, async (req: Request, res: Response) => {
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
    const passwordValidation = validatePassword(newPassword);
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
    const { data: user, error: userError } = await supabase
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
    const isPasswordValid = await verifyPassword(oldPassword, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    // Hash new password
    const hashedPassword = await hashPassword(newPassword);

    // Update password
    const { error: updateError } = await supabase
      .from('users')
      .update({ password_hash: hashedPassword, updated_at: new Date().toISOString() })
      .eq('user_id', user_id);

    if (updateError) {
      console.error('Password change error:', updateError);
      return res.status(500).json({ error: 'Failed to change password' });
    }

    // Invalidate all refresh tokens for this user (force re-login everywhere)
    await supabase
      .from('refresh_tokens')
      .delete()
      .eq('user_id', user_id);

    void AuditService.logActivity(user_id, req.user?.role, 'PASSWORD_CHANGED', {
      details: { email: user.email },
      ip: clientIp(req),
    });

    res.json({
      success: true,
      message: 'Password changed successfully. Please log in again.',
    });
  } catch (error: any) {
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
router.post('/deactivate-account', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { password } = req.body;
    const user_id = req.user?.user_id;

    if (!user_id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Get user details
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('user_id, email, password_hash, google_id')
      .eq('user_id', user_id)
      .single();

    if (userError || !user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // If user has a password, verify it for security
    if (user.password_hash && password) {
      const isPasswordValid = await verifyPassword(password, user.password_hash);
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Password is incorrect' });
      }
    }

    // Deactivate account (soft delete)
    const { error: updateError } = await supabase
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
    await supabase
      .from('refresh_tokens')
      .delete()
      .eq('user_id', user_id);

    void AuditService.logActivity(user_id, req.user?.role, 'ACCOUNT_DEACTIVATED', {
      details: { email: user.email },
      ip: clientIp(req),
      severity: 'warning',
    });

    res.json({
      success: true,
      message: 'Account deactivated successfully. You have been logged out.',
    });
  } catch (error: any) {
    console.error('Account deactivation error:', error);
    res.status(500).json({ error: 'Failed to deactivate account' });
  }
});

/**
 * GET /api/auth/profile
 * Fetch user profile. Auto-creates a basic profile if one doesn't exist.
 */
router.get('/profile', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { user_id, email, role } = req.user!;
    let profile = null;

    if (role === 'customer') {
      const { data, error } = await supabase.from('customer_profile').select('*').eq('user_id', user_id).maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      profile = data;

      if (profile) {
        // Alias database fields to photo_url for mobile compatibility
        profile.photo_url = profile.profile_image_url || profile.profile_picture;
      }

      if (!profile) {
        const { data: newProfile, error: insertError } = await supabase
          .from('customer_profile')
          .insert([{ user_id, full_name: email.split('@')[0] }])
          .select()
          .single();
        if (insertError) throw insertError;
        profile = newProfile;
      }
    } else if (role === 'owner') {
      const { data, error } = await supabase.from('owner_profile').select('*').eq('user_id', user_id).maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      profile = data;

      if (profile) {
        // Alias database fields to photo_url for mobile compatibility.
        // If profile_picture was never added, use the newest file already uploaded.
        profile.photo_url =
          profile.profile_image_url ||
          profile.profile_picture ||
          (await latestProfilePhotoUrl(user_id));
      }

      if (!profile) {
        const { data: newProfile, error: insertError } = await supabase
          .from('owner_profile')
          .insert([{ user_id, full_name: email.split('@')[0], registration_status: 'pending' }])
          .select()
          .single();
        if (insertError) throw insertError;
        profile = newProfile;
        if (profile) {
          profile.photo_url = await latestProfilePhotoUrl(user_id);
        }
      }
    }

    if (profile) {
      profile.photo_url = profile.photo_url || profile.profile_image_url || profile.profile_picture || null;
      profile.email = email;
      profile.role = role;
    }

    res.json({ success: true, profile: profile ?? { email, role } });
  } catch (error: any) {
    console.error('Profile fetch error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch profile' });
  }
});

export default router;
