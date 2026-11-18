import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';
import dns from 'dns';

// Render cloud environments have no outbound IPv6 route (causes ENETUNREACH on Gmail SMTP)
try {
  dns.setDefaultResultOrder?.('ipv4first');
} catch {}

const DEFAULT_SMTP_USER = 'rcinsoma.chmsu@gmail.com';
const DEFAULT_SMTP_PASS = 'uqpvbbyofyojnnjv';
const DEFAULT_RESEND_KEY = 're_QgQSjGYb_J4EtwKZdeLVDDKa4N4Ld6L53';

export function resendApiKey(): string | null {
  return process.env.RESEND_API_KEY?.trim() || DEFAULT_RESEND_KEY;
}

function smtpUser(): string {
  return process.env.SMTP_USER?.trim() || DEFAULT_SMTP_USER;
}

function smtpPass(): string {
  const pass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  return pass?.trim() ? pass.trim().replace(/\s+/g, '') : DEFAULT_SMTP_PASS;
}

export function isEmailConfigured(): boolean {
  return Boolean(resendApiKey() || (smtpUser() && smtpPass()));
}

/** Gmail SMTP must authenticate as a real mailbox; prefer SMTP_USER as From. */
function resolveFromAddress(): string {
  const configured = process.env.EMAIL_FROM?.trim();
  const user = smtpUser();
  if (user?.includes('@')) {
    if (
      !configured ||
      /noreply@washqueue\.com$/i.test(configured) ||
      /@example\./i.test(configured) ||
      /yourdomain/i.test(configured)
    ) {
      return user;
    }
  }
  return configured || user || 'rcinsoma.chmsu@gmail.com';
}

export const EMAIL_LOGO_CID = 'washqueue-logo';

function getLogoPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../public/branding/washqueue-logo.png'),
    path.resolve(__dirname, '../public/branding/washqueue-logo.png'),
    path.resolve(process.cwd(), 'packages/backend/public/branding/washqueue-logo.png'),
    path.resolve(process.cwd(), 'public/branding/washqueue-logo.png'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export const emailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: 465, // Enforce 465 SSL to bypass cloud port 587 blocks
  secure: true,
  family: 4, // Enforce IPv4 because Render has no IPv6 outbound route (ENETUNREACH)
  auth: {
    user: smtpUser(),
    pass: smtpPass(),
  },
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 10000,
} as any);

export const emailConfig = {
  get from() {
    return resolveFromAddress();
  },
  /** Inbox display name, e.g. "WashQueue" <you@gmail.com> */
  fromName: process.env.EMAIL_FROM_NAME?.trim() || 'WashQueue',
  frontendUrl:
    process.env.FRONTEND_URL ||
    (process.env.NODE_ENV === 'production' ? 'https://web-ten-fawn-58.vercel.app' : 'http://localhost:3000'),
  backendUrl:
    process.env.BACKEND_URL ||
    (process.env.NODE_ENV === 'production' ? 'https://geomapping-capstone.onrender.com' : 'http://localhost:5000'),
};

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

async function sendViaResend(
  to: string,
  subject: string,
  html: string,
  text?: string,
): Promise<boolean> {
  const apiKey = resendApiKey();
  if (!apiKey) return false;

  const from = process.env.RESEND_FROM?.trim() || 'WashQueue <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
      text: text || undefined,
    }),
  });

  if (!res.ok) {
    const errorBody = await res.text();
    console.error(`[email/resend] HTTP ${res.status}:`, errorBody);
    return false;
  }

  const result: any = await res.json();
  console.log(`✓ [email/resend] Successfully sent to ${to}, id:`, result?.id);
  return true;
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text?: string,
): Promise<boolean> {
  if (!isEmailConfigured()) {
    console.error('Email send skipped: Neither RESEND_API_KEY nor SMTP are configured');
    return false;
  }

  // 1. Prefer Resend HTTP API (Port 443 HTTPS - Never blocked by Render or other cloud firewalls)
  if (resendApiKey()) {
    try {
      const resendSuccess = await sendViaResend(to, subject, html, text);
      if (resendSuccess) return true;
      console.warn('[email] Resend HTTP delivery failed, falling back to SMTP...');
    } catch (err: any) {
      console.error('[email/resend] Unexpected error:', err?.message || err);
    }
  }

  // 2. Fall back to SMTP (Gmail / Nodemailer)
  try {
    const logoFile = getLogoPath();
    const attachments = logoFile
      ? [
          {
            filename: 'washqueue-logo.png',
            path: logoFile,
            cid: EMAIL_LOGO_CID,
            contentDisposition: 'inline' as const,
          },
        ]
      : [];

    const sendPromise = emailTransporter.sendMail({
      from: `"${emailConfig.fromName}" <${emailConfig.from}>`,
      to,
      subject,
      text: text || 'WashQueue',
      html,
      attachments,
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Email send timed out after 12 seconds')), 12000),
    );

    await Promise.race([sendPromise, timeoutPromise]);
    return true;
  } catch (error: any) {
    const msg = String(error?.response || error?.message || error);
    console.error('Email send error:', msg);
    if (/BadCredentials|Username and Password not accepted|535/i.test(msg)) {
      console.error(
        '[email] Gmail rejected SMTP_USER/SMTP_PASS. Create a Google App Password ' +
          'and set it with: fly secrets set SMTP_PASS="xxxx xxxx xxxx xxxx" -a washqueue-api',
      );
    }
    return false;
  }
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Shared transactional shell — teal brand, table-based for email clients. */
function emailShell(options: {
  preheader: string;
  title: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  const year = new Date().getFullYear();
  const preheader = escapeHtml(options.preheader);
  const title = escapeHtml(options.title);
  const footerNote =
    options.footerNote ||
    'This message was sent by WashQueue. If you did not expect it, you can ignore this email.';
  const logoSrc = getLogoPath()
    ? `cid:${EMAIL_LOGO_CID}`
    : 'https://washqueue.online/branding/washqueue-logo.png';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#F1F5F9;-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${preheader}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F1F5F9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E2E8F0;">
          <tr>
            <td style="background:#0F172A;padding:24px 32px;text-align:left;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <img src="${logoSrc}" alt="WashQueue" width="46" height="46" style="display:block;width:46px;height:46px;border-radius:10px;border:0;outline:none;" />
                  </td>
                  <td style="padding-left:14px;vertical-align:middle;">
                    <div style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:20px;font-weight:800;color:#FFFFFF;letter-spacing:0.3px;line-height:1.2;">
                      WashQueue
                    </div>
                    <div style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:600;color:#2DD4BF;letter-spacing:1.2px;text-transform:uppercase;margin-top:2px;">
                      Smart Queue &amp; Map
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="height:3px;background:#0D9488;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:36px 32px 28px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
              <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;color:#0F172A;letter-spacing:-0.3px;">
                ${title}
              </h1>
              ${options.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 28px;border-top:1px solid #E2E8F0;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#64748B;">
              <p style="margin:0 0 8px;">${escapeHtml(footerNote)}</p>
              <p style="margin:0;">
                <a href="https://washqueue.online" style="color:#0D9488;text-decoration:none;font-weight:600;">washqueue.online</a>
                &nbsp;·&nbsp; © ${year} WashQueue
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function primaryButton(href: string, label: string): string {
  const safeHref = escapeHtml(href);
  const safeLabel = escapeHtml(label);
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px;">
      <tr>
        <td style="border-radius:10px;background:#0D9488;">
          <a href="${safeHref}" style="display:inline-block;padding:14px 28px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;letter-spacing:0.2px;">
            ${safeLabel}
          </a>
        </td>
      </tr>
    </table>`;
}

function mutedParagraph(text: string): string {
  return `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#475569;">${text}</p>`;
}

export const emailTemplates = {
  verificationEmail: (verificationLink: string, verificationCode: string) => ({
    subject: `Your WashQueue Verification Code: ${verificationCode}`,
    html: emailShell({
      preheader: `Your WashQueue verification code is ${verificationCode}. Confirm your email to activate your account.`,
      title: 'Verify your email address',
      bodyHtml: `
        ${mutedParagraph(
          'Thanks for joining WashQueue! Enter the 6-digit verification code below in the app to activate your account and start booking:',
        )}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 24px;width:100%;">
          <tr>
            <td align="center" style="background:#F0FDFA;border:2px dashed #0D9488;border-radius:14px;padding:22px 16px;">
              <div style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:2px;color:#0F766E;text-transform:uppercase;margin-bottom:8px;">
                One-Time Verification Code (OTP)
              </div>
              <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:36px;font-weight:800;letter-spacing:10px;color:#0F172A;padding-left:10px;">
                ${escapeHtml(verificationCode)}
              </div>
              <div style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#64748B;margin-top:8px;">
                Valid for 10 minutes
              </div>
            </td>
          </tr>
        </table>
        ${mutedParagraph(
          'Or tap the button below to verify your email directly in your browser:',
        )}
        ${primaryButton(verificationLink, 'Verify email address')}
        <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#94A3B8;">
          If you did not request this verification code, please ignore this email.
        </p>
      `,
    }),
    text: `Your WashQueue verification code is: ${verificationCode}\n\nEnter this 6-digit code in the app to activate your account.\n\nOr open this link: ${verificationLink}\n\nThis code expires in 10 minutes.`,
  }),

  resetPasswordEmail: (resetLink: string) => ({
    subject: 'Reset your WashQueue password',
    html: emailShell({
      preheader: 'Use this secure link to choose a new password. It expires in 1 hour.',
      title: 'Reset your password',
      bodyHtml: `
        ${mutedParagraph(
          'We received a request to reset the password for your WashQueue account. Click the button below to choose a new password.',
        )}
        ${primaryButton(resetLink, 'Reset password')}
        <p style="margin:24px 0 8px;font-size:13px;line-height:1.6;color:#64748B;">
          Or copy this link into your browser:
        </p>
        <p style="margin:0 0 24px;padding:12px 14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5;color:#334155;word-break:break-all;">
          ${escapeHtml(resetLink)}
        </p>
        <p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#0F172A;font-weight:600;">
          This link expires in 1 hour.
        </p>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#94A3B8;">
          If you did not request a password reset, you can safely ignore this email. Your password will stay the same.
        </p>
      `,
      footerNote:
        'For your security, WashQueue will never ask you to share this link or your password.',
    }),
    text: `Reset your WashQueue password\n\nOpen: ${resetLink}\n\nThis link expires in 1 hour.\n\nIf you did not request this, ignore this email.`,
  }),

  welcomeEmail: (name: string) => {
    const safeName = escapeHtml(name || 'there');
    return {
      subject: 'Welcome to WashQueue',
      html: emailShell({
        preheader: 'Your account is ready. Find shops, book washes, and earn rewards.',
        title: `Welcome, ${safeName}`,
        bodyHtml: `
          ${mutedParagraph(
            'Your WashQueue account is active. Here is what you can do next:',
          )}
          <ul style="margin:0 0 24px;padding-left:20px;font-size:15px;line-height:1.8;color:#475569;">
            <li>Find nearby car wash shops on the map</li>
            <li>Book a time that works for you</li>
            <li>Earn and redeem loyalty points</li>
            <li>Share feedback after each wash</li>
          </ul>
          ${primaryButton('https://washqueue.online', 'Open WashQueue')}
        `,
      }),
      text: `Welcome to WashQueue, ${name || 'there'}!\n\nYour account is active. Open https://washqueue.online to get started.`,
    };
  },
};
