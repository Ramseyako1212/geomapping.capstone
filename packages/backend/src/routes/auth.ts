import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import {
  hashPassword,
  verifyPassword,
  generateToken,
  generateVerificationToken,
  verifyVerificationToken,
} from '../utils/auth';
import { authMiddleware } from '../middleware/auth';
import { OAuth2Client } from 'google-auth-library';

const router = Router();

// Initialize Google OAuth Client
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '795576483722-g733gnnvaoi0lad56u2bb4vgco7ag4n4.apps.googleusercontent.com';
const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID);

/**
 * POST /api/auth/google-login
 * Login or register with Google OAuth
 * Body: { id_token, role }
 */
router.post('/google-login', async (req: Request, res: Response) => {
  try {
    const { id_token, role } = req.body;

    if (!id_token) {
      return res.status(400).json({ error: 'ID token required' });
    }

    // Verify Google ID token or Access Token
    let ticket;
    let payload;
    
    try {
      // Try verifying as ID token first
      ticket = await oauthClient.verifyIdToken({
        idToken: id_token,
        audience: GOOGLE_CLIENT_ID,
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
        console.error('Token verification failed entirely:', accessTokenError.message);
        return res.status(401).json({ error: 'Invalid or expired Google token' });
      }
    }

    if (!payload) {
      return res.status(401).json({ error: 'Unable to retrieve token payload' });
    }

    const email = (payload as any).email;
    const google_id = (payload as any).sub; // Subject ID from Google
    const full_name = (payload as any).name || '';

    if (!email) {
      return res.status(400).json({ error: 'Email not found in token' });
    }

    // Check if user exists (check by email OR google_id)
    const { data: existingUser, error: selectError } = await supabase
      .from('users')
      .select('*')
      .or(`email.eq.${email},google_id.eq.${google_id}`)
      .maybeSingle();

    if (selectError) {
      console.error('Supabase query error:', selectError);
      throw selectError;
    }

    if (existingUser) {
      // User exists - verify Google ID matches if already set
      if (existingUser.google_id && existingUser.google_id !== google_id) {
        return res.status(400).json({ error: 'Email already registered with different account' });
      }

      // Update google_id if it's missing but email matches
      if (!existingUser.google_id && existingUser.email === email) {
        console.log('Updating existing user with Google ID');
        await supabase
          .from('users')
          .update({ google_id: google_id })
          .eq('user_id', existingUser.user_id);
      }

      // Generate token for existing user
      const token = generateToken({
        user_id: existingUser.user_id,
        email: existingUser.email,
        role: existingUser.role,
      });

      return res.json({
        success: true,
        token,
        user: {
          user_id: existingUser.user_id,
          email: existingUser.email,
          role: existingUser.role,
        },
      });
    }

    // Create new user
    console.log('Creating new user from Google login:', email);
    const { data: newUser, error: insertError } = await supabase
      .from('users')
      .insert([
        {
          email,
          google_id,
          role: role || 'customer',
          is_active: true,
        },
      ])
      .select()
      .single();

    if (insertError) {
      console.error('Supabase insert error:', insertError);
      throw insertError;
    }

    // Attempt to create profile
    try {
      if (newUser.role === 'customer') {
        await supabase.from('customer_profile').insert({
          user_id: newUser.user_id,
          full_name: full_name,
        });
      } else if (newUser.role === 'owner') {
        await supabase.from('owner_profile').insert({
          user_id: newUser.user_id,
          full_name: full_name,
        });
      }
    } catch (profileError) {
      console.error('Error creating profile during Google login:', profileError);
    }

    // Generate token
    const token = generateToken({
      user_id: newUser.user_id,
      email: newUser.email,
      role: newUser.role,
    });

    res.json({
      success: true,
      token,
      user: {
        user_id: newUser.user_id,
        email: newUser.email,
        role: newUser.role,
        isNewUser: true,
        full_name: full_name
      },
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
router.post('/email-register', async (req: Request, res: Response) => {
  try {
    const { email, password, full_name } = req.body;

    if (!email || !password || !full_name) {
      return res.status(400).json({ error: 'Email, password, and name required' });
    }

    // Check if email already exists
    const { data: existingUser } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .single();

    if (existingUser) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    // Hash password
    const password_hash = await hashPassword(password);

    // Create new user (email not yet verified)
    const { data: newUser, error: insertError } = await supabase
      .from('users')
      .insert([
        {
          email,
          password_hash,
          role: 'customer', // Default role
          is_active: true,
        },
      ])
      .select()
      .single();

    if (insertError) throw insertError;

    // Generate verification token
    const verificationToken = generateVerificationToken(email);

    // In a real app, send email with verification link
    // For now, return token to be used in verification endpoint
    // In production: await sendVerificationEmail(email, verificationToken);

    res.json({
      success: true,
      message: 'Registration successful. Please verify your email.',
      user_id: newUser.user_id,
      email: newUser.email,
      verification_token: verificationToken, // For testing only, remove in production
    });
  } catch (error: any) {
    console.error('Email register error:', error);
    res.status(400).json({ error: error.message || 'Registration failed' });
  }
});

/**
 * POST /api/auth/email-login
 * Login with email and password
 * Body: { email, password }
 */
router.post('/email-login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    // Find user by email
    const { data: user, error: selectError } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .single();

    if (selectError || !user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Check if user registered with password
    if (!user.password_hash) {
      return res.status(401).json({ error: 'Please login with Google' });
    }

    // Verify password
    const passwordValid = await verifyPassword(password, user.password_hash);
    if (!passwordValid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Generate token
    const token = generateToken({
      user_id: user.user_id,
      email: user.email,
      role: user.role,
    });

    res.json({
      success: true,
      token,
      user: {
        user_id: user.user_id,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: any) {
    console.error('Email login error:', error);
    res.status(401).json({ error: error.message || 'Login failed' });
  }
});

/**
 * POST /api/auth/verify-email
 * Verify email with token
 * Body: { token }
 */
router.post('/verify-email', async (req: Request, res: Response) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({ error: 'Verification token required' });
    }

    // Verify token
    const verified = verifyVerificationToken(token);
    if (!verified) {
      return res.status(400).json({ error: 'Invalid or expired verification token' });
    }

    // Mark user as email verified by creating a profile
    // This also serves as marking the email as verified
    const { data: user, error: selectError } = await supabase
      .from('users')
      .select('*')
      .eq('email', verified.email)
      .single();

    if (selectError || !user) {
      return res.status(400).json({ error: 'User not found' });
    }

    // For email-registered users, mark as verified
    // We'll add an is_email_verified flag to the users table
    // For now, proceed to role selection
    res.json({
      success: true,
      message: 'Email verified successfully',
      user_id: user.user_id,
      email: user.email,
    });
  } catch (error: any) {
    console.error('Email verification error:', error);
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

    // Find user
    const { data: user } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .single();

    if (!user) {
      return res.status(400).json({ error: 'User not found' });
    }

    // Generate new verification token
    const verificationToken = generateVerificationToken(email);

    // In production: await sendVerificationEmail(email, verificationToken);

    res.json({
      success: true,
      message: 'Verification email resent',
      verification_token: verificationToken, // For testing only
    });
  } catch (error: any) {
    console.error('Resend verification error:', error);
    res.status(400).json({ error: error.message || 'Resend failed' });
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

    if (!user_id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (!['customer', 'owner'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role. Must be customer or owner.' });
    }

    // Update user role
    const { error: updateError } = await supabase
      .from('users')
      .update({ role })
      .eq('user_id', user_id);

    if (updateError) throw updateError;

    // Get user's full name from Google or email registration
    const { data: user } = await supabase
      .from('users')
      .select('email')
      .eq('user_id', user_id)
      .single();

    // Create role-specific profile
    if (role === 'customer') {
      const { error: profileError } = await supabase.from('customer_profile').insert([
        {
          user_id,
          full_name: '', // Will be filled in /setup-profile
          contact_number: null,
          profile_image_url: null,
          date_registered: new Date().toISOString(),
        },
      ]);

      if (profileError) throw profileError;
    } else if (role === 'owner') {
      const { error: profileError } = await supabase.from('owner_profile').insert([
        {
          user_id,
          full_name: '', // Will be filled in /shop-setup
          contact_number: null,
          government_id_type: null,
          government_id_number: null,
          registration_status: 'pending',
          date_registered: new Date().toISOString(),
        },
      ]);

      if (profileError) throw profileError;
    }

    res.json({
      success: true,
      message: `Role selected as ${role}`,
      role,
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

    res.json({
      user: {
        user_id: user.user_id,
        email: user.email,
        role: user.role,
        is_active: user.is_active,
        created_at: user.created_at,
      },
      profile,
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

export default router;
