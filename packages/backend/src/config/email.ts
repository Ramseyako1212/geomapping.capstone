import nodemailer from 'nodemailer';

function smtpPass(): string | undefined {
  const pass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  return pass?.trim() ? pass.trim() : undefined;
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_USER?.trim() && smtpPass());
}

/** Gmail SMTP must authenticate as a real mailbox; prefer SMTP_USER as From. */
function resolveFromAddress(): string {
  const configured = process.env.EMAIL_FROM?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  if (smtpUser?.includes('@')) {
    if (
      !configured ||
      /noreply@washqueue\.com$/i.test(configured) ||
      /@example\./i.test(configured) ||
      /yourdomain/i.test(configured)
    ) {
      return smtpUser;
    }
  }
  return configured || smtpUser || 'noreply@washqueue.com';
}

export const emailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT || '587', 10),
  secure: process.env.SMTP_SECURE === 'true',
  family: 4,
  auth: {
    user: process.env.SMTP_USER?.trim(),
    pass: smtpPass(),
  },
} as any);

export const emailConfig = {
  get from() {
    return resolveFromAddress();
  },
  /** Inbox display name, e.g. "WashQueue" <you@gmail.com> */
  fromName: process.env.EMAIL_FROM_NAME?.trim() || 'WashQueue',
  frontendUrl:
    process.env.FRONTEND_URL ||
    (process.env.NODE_ENV === 'production' ? 'https://washqueue.online' : 'http://localhost:3000'),
  backendUrl:
    process.env.BACKEND_URL ||
    (process.env.NODE_ENV === 'production' ? 'https://washqueue.online' : 'http://localhost:5000'),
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

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text?: string,
): Promise<boolean> {
  if (!isEmailConfigured()) {
    console.error('Email send skipped: SMTP_USER / SMTP_PASS are not configured');
    return false;
  }
  try {
    await emailTransporter.sendMail({
      from: `"${emailConfig.fromName}" <${emailConfig.from}>`,
      to,
      subject,
      text: text || 'WashQueue',
      html,
    });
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
            <td style="background:#0F172A;padding:28px 32px;text-align:left;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="width:40px;height:40px;background:#0D9488;border-radius:10px;text-align:center;vertical-align:middle;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:18px;font-weight:700;color:#FFFFFF;letter-spacing:-0.5px;">
                    W
                  </td>
                  <td style="padding-left:12px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:18px;font-weight:700;color:#FFFFFF;letter-spacing:0.2px;">
                    WashQueue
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
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;">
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
    subject: 'Verify your WashQueue email',
    html: emailShell({
      preheader: 'Confirm your email to activate your WashQueue account.',
      title: 'Verify your email',
      bodyHtml: `
        ${mutedParagraph(
          'Thanks for joining WashQueue. Confirm your email address to activate your account and start booking.',
        )}
        ${primaryButton(verificationLink, 'Verify email')}
        <p style="margin:20px 0 8px;font-size:13px;line-height:1.6;color:#64748B;">
          Or enter this code in the app:
        </p>
        <p style="margin:0 0 20px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:4px;color:#0F172A;">
          ${escapeHtml(verificationCode)}
        </p>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#94A3B8;">
          This link expires in 24 hours. If you did not create an account, you can ignore this message.
        </p>
      `,
    }),
    text: `Verify your WashQueue email\n\nOpen: ${verificationLink}\n\nOr enter code: ${verificationCode}\n\nThis link expires in 24 hours.`,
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
