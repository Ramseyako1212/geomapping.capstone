const fs = require('node:fs');
const path = require('node:path');
const raw = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
const line = raw.split(/\r?\n/).find((l) => l.startsWith('SMTP_PASS='));
if (!line) {
  console.log('SMTP_PASS missing');
  process.exit(0);
}
let value = line.slice('SMTP_PASS='.length);
const quoted =
  (value.startsWith('"') && value.endsWith('"')) ||
  (value.startsWith("'") && value.endsWith("'"));
if (quoted) value = value.slice(1, -1);
console.log(
  JSON.stringify({
    len: value.length,
    hasSpace: /\s/.test(value),
    quoted,
    printable: /^[\x20-\x7E]*$/.test(value),
  }),
);
