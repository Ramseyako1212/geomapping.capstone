const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const jwt = require('jsonwebtoken');
const https = require('https');

const token = jwt.sign(
  {
    email: 'test_probe@example.com',
    type: 'password_reset',
    timestamp: Date.now(),
    pwdFp: 'mDS9q6BkPhcK',
  },
  process.env.JWT_SECRET,
  { expiresIn: '1h' },
);

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve({ status: res.statusCode, body: d }));
      })
      .on('error', reject);
  });
}

function post(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = JSON.stringify(body);
    const r = https.request(
      {
        hostname: u.hostname,
        path: u.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
      },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve({ status: res.statusCode, body: d }));
      },
    );
    r.on('error', reject);
    r.write(data);
    r.end();
  });
}

(async () => {
  const encoded = encodeURIComponent(token);
  const v = await get(`https://washqueue.online/api/auth/reset-password/${encoded}`);
  console.log('validate_status', v.status, v.body);
  const parsedV = JSON.parse(v.body);
  if (parsedV.valid !== true) {
    console.log('local_jwt_does_not_match_prod');
    process.exit(0);
  }
  const newPass = `ProbeReset${Date.now().toString().slice(-6)}A1`;
  const reset = await post('https://washqueue.online/api/auth/reset-password', {
    token,
    newPassword: newPass,
    confirmPassword: newPass,
  });
  console.log('reset', reset.status, reset.body);
  const login = await post('https://washqueue.online/api/auth/login', {
    email: 'test_probe@example.com',
    password: newPass,
    role: 'customer',
  });
  const loginBody = JSON.parse(login.body);
  console.log(
    'login_status',
    login.status,
    'has_user',
    Boolean(loginBody.user || loginBody.token),
    'keys',
    Object.keys(loginBody).slice(0, 8).join(','),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
