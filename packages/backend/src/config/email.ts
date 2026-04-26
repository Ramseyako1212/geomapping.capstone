import nodemailer from 'nodemailer';

// Configure Nodemailer transporter
export const emailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_SECURE === 'true', // false for TLS, true for SSL
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// Email configuration
export const emailConfig = {
  from: process.env.EMAIL_FROM || 'noreply@washqueue.com',
  fromName: process.env.EMAIL_FROM_NAME || 'WASHQUEUE',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  backendUrl: process.env.BACKEND_URL || 'http://localhost:5000',
};

// Verify transporter connection
export async function verifyEmailConnection() {
  try {
    await emailTransporter.verify();
    console.log('✓ Email service ready');
    return true;
  } catch (error) {
    console.error('✗ Email service error:', error);
    return false;
  }
}

// Send email helper
export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text?: string
): Promise<boolean> {
  try {
    await emailTransporter.sendMail({
      from: `${emailConfig.fromName} <${emailConfig.from}>`,
      to,
      subject,
      text: text || 'WASHQUEUE',
      html,
    });
    return true;
  } catch (error) {
    console.error('Email send error:', error);
    return false;
  }
}

// Email templates
export const emailTemplates = {
  // Verification email template
  verificationEmail: (verificationLink: string, verificationCode: string) => ({
    subject: 'Verify Your WASHQUEUE Email',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 20px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: white; margin: 0;">WASHQUEUE</h1>
        </div>
        <div style="padding: 40px; background: #f9f9f9; text-align: center;">
          <h2 style="color: #333; margin-top: 0;">Verify Your Email Address</h2>
          <p style="color: #666; font-size: 16px; line-height: 1.6;">
            Thank you for signing up! Please verify your email address to activate your account and start enjoying WASHQUEUE.
          </p>
          <a href="${verificationLink}" style="display: inline-block; background: #667eea; color: white; text-decoration: none; padding: 12px 30px; border-radius: 4px; font-weight: bold; margin: 20px 0;">
            Verify Email Address
          </a>
          <p style="color: #999; font-size: 14px; margin-top: 20px;">
            Or enter this code in the app: <strong style="font-size: 18px; letter-spacing: 2px;">${verificationCode}</strong>
          </p>
          <p style="color: #999; font-size: 12px; margin-top: 30px;">
            This link expires in 24 hours. If you didn't request this, please ignore this email.
          </p>
        </div>
        <div style="padding: 20px; background: #f0f0f0; text-align: center; font-size: 12px; color: #999; border-radius: 0 0 8px 8px;">
          <p style="margin: 0;">© 2026 WASHQUEUE. All rights reserved.</p>
        </div>
      </div>
    `,
    text: `Verify your email\n\nClick here to verify: ${verificationLink}\n\nOr enter code: ${verificationCode}\n\nThis link expires in 24 hours.`,
  }),

  // Password reset email template
  resetPasswordEmail: (resetLink: string) => ({
    subject: 'Reset Your WASHQUEUE Password',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 20px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: white; margin: 0;">WASHQUEUE</h1>
        </div>
        <div style="padding: 40px; background: #f9f9f9; text-align: center;">
          <h2 style="color: #333; margin-top: 0;">Reset Your Password</h2>
          <p style="color: #666; font-size: 16px; line-height: 1.6;">
            We received a request to reset your password. Click the button below to create a new password.
          </p>
          <a href="${resetLink}" style="display: inline-block; background: #667eea; color: white; text-decoration: none; padding: 12px 30px; border-radius: 4px; font-weight: bold; margin: 20px 0;">
            Reset Password
          </a>
          <p style="color: #999; font-size: 14px; margin-top: 20px;">
            Or copy this link: <br/>
            <code style="background: #e0e0e0; padding: 8px; border-radius: 4px; display: inline-block; margin-top: 10px; word-break: break-all;">${resetLink}</code>
          </p>
          <p style="color: #ff6b6b; font-weight: bold; margin-top: 30px;">
            This link expires in 1 hour.
          </p>
          <p style="color: #999; font-size: 12px; margin-top: 20px;">
            If you didn't request this, please change your password immediately or contact support.
          </p>
        </div>
        <div style="padding: 20px; background: #f0f0f0; text-align: center; font-size: 12px; color: #999; border-radius: 0 0 8px 8px;">
          <p style="margin: 0;">© 2026 WASHQUEUE. All rights reserved.</p>
        </div>
      </div>
    `,
    text: `Reset your password\n\nClick here: ${resetLink}\n\nThis link expires in 1 hour.\n\nIf you didn't request this, change your password immediately.`,
  }),

  // Welcome email template
  welcomeEmail: (name: string) => ({
    subject: 'Welcome to WASHQUEUE!',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 20px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: white; margin: 0;">WASHQUEUE</h1>
        </div>
        <div style="padding: 40px; background: #f9f9f9;">
          <h2 style="color: #333;">Welcome, ${name}!</h2>
          <p style="color: #666; font-size: 16px; line-height: 1.6;">
            Your account has been verified and is now active. You can now enjoy all the features of WASHQUEUE:
          </p>
          <ul style="color: #666; font-size: 16px; line-height: 1.8;">
            <li>📍 Find and queue at car wash shops near you</li>
            <li>⏰ Book appointments in advance</li>
            <li>🎁 Earn and redeem loyalty points</li>
            <li>⭐ Share your feedback and reviews</li>
          </ul>
          <p style="color: #666; font-size: 14px; margin-top: 30px;">
            Have questions? Visit our help center or contact support.
          </p>
        </div>
        <div style="padding: 20px; background: #f0f0f0; text-align: center; font-size: 12px; color: #999; border-radius: 0 0 8px 8px;">
          <p style="margin: 0;">© 2026 WASHQUEUE. All rights reserved.</p>
        </div>
      </div>
    `,
    text: `Welcome to WASHQUEUE!\n\nYour account is now active. Start discovering car wash shops near you.`,
  }),
};
