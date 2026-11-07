const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const envPath = path.join(__dirname, '..', '.env');
const allowed = new Set([
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_SECURE',
  'EMAIL_FROM',
  'EMAIL_FROM_NAME',
]);

const raw = fs.readFileSync(envPath, 'utf8');
const pairs = [];
for (const line of raw.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eq = trimmed.indexOf('=');
  if (eq < 1) continue;
  const key = trimmed.slice(0, eq).trim();
  if (!allowed.has(key)) continue;
  let value = trimmed.slice(eq + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  if (!value) continue;
  pairs.push(`${key}=${value}`);
}

if (pairs.length < 4) {
  console.error('Not enough SMTP keys in local .env to import.');
  process.exit(1);
}

console.log(`Importing ${pairs.length} SMTP/email secrets to washqueue-api (values hidden).`);
console.log(`Keys: ${pairs.map((p) => p.split('=')[0]).join(', ')}`);

const fly = process.env.USERPROFILE
  ? path.join(process.env.USERPROFILE, '.fly', 'bin', 'flyctl.exe')
  : 'flyctl';

const result = spawnSync(fly, ['secrets', 'import', '-a', 'washqueue-api'], {
  input: pairs.join('\n') + '\n',
  encoding: 'utf8',
  stdio: ['pipe', 'pipe', 'pipe'],
});

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exit(result.status === null ? 1 : result.status);
