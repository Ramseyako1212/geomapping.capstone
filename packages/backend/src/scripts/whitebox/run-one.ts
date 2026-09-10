/**
 * PHPUnit-style single white-box test runner.
 * Usage: ts-node src/scripts/whitebox/run-one.ts WB01
 */
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../../.env') });

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'whitebox-test-jwt-secret-minimum-32-characters-long';
process.env.REFRESH_SECRET =
  process.env.REFRESH_SECRET || 'whitebox-test-refresh-secret-minimum-32-characters';

import { CASES, CaseDef, normalizeId } from './cases';

function printPass(meta: CaseDef, assertions: number, durationMs: number) {
  const sec = (durationMs / 1000).toFixed(2);
  console.log('');
  console.log('   PASS');
  console.log(`   ${meta.testFile}`);
  console.log(`   ✓ ${meta.description} (${sec}s)`);
  console.log('');
  console.log(`   Tests:       1 passed`);
  console.log(`   Assertions:  ${assertions}`);
  console.log(`   Duration:    ${sec}s`);
  console.log('');
  console.log(`   Source code tested:`);
  console.log(`   ${meta.sourceFile}`);
  console.log(`   Function: ${meta.functionName}`);
}

function printFail(meta: CaseDef, err: unknown, durationMs: number) {
  const sec = (durationMs / 1000).toFixed(2);
  console.log('');
  console.log('   FAIL');
  console.log(`   ${meta.testFile}`);
  console.log(`   ✗ ${meta.description} (${sec}s)`);
  console.log('');
  console.log(`   Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

export async function execute(id: string) {
  const key = normalizeId(id);
  const meta = CASES[key];
  if (!meta) {
    console.error(`Unknown test id "${id}". Use WB01 through WB15.`);
    process.exit(1);
  }

  console.log(`\n> npm run test:${key.toLowerCase()}\n`);

  const start = Date.now();
  try {
    const assertions = await meta.run();
    printPass(meta, assertions, Date.now() - start);
  } catch (err) {
    printFail(meta, err, Date.now() - start);
  }
}

if (require.main === module) {
  const id = process.argv[2];
  if (!id) {
    console.error('Usage: ts-node run-one.ts WB01');
    process.exit(1);
  }
  execute(id).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
