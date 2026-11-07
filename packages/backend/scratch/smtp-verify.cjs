const nodemailer = require('nodemailer');

const user = (process.env.SMTP_USER || '').trim();
const pass = (process.env.SMTP_PASS || process.env.SMTP_PASSWORD || '').trim();
const host = process.env.SMTP_HOST || 'smtp.gmail.com';
const port = Number(process.env.SMTP_PORT || 587);
const secure = process.env.SMTP_SECURE === 'true';
const from = process.env.EMAIL_FROM || '';

console.log(JSON.stringify({
  user_set: Boolean(user),
  user_looks_like_email: user.includes('@'),
  pass_set: Boolean(pass),
  pass_len: pass.length,
  host,
  port,
  secure,
  from,
  frontend: process.env.FRONTEND_URL || null,
}, null, 2));

if (!user || !pass) {
  console.log('VERIFY_FAIL missing credentials');
  process.exit(1);
}

const t = nodemailer.createTransport({
  host,
  port,
  secure,
  family: 4,
  auth: { user, pass },
});

t.verify()
  .then(() => {
    console.log('VERIFY_OK');
    process.exit(0);
  })
  .catch((e) => {
    console.log('VERIFY_FAIL', (e && (e.response || e.message)) || String(e));
    process.exit(1);
  });
