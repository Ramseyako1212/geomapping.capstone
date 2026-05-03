/**
 * Quick smoke test for the CSV-based analysis engine.
 * Run with: npx ts-node test_analysis.ts  (from packages/backend/)
 */
process.chdir(__dirname + '/src'); // make __dirname resolve to src for csv-loader paths

import { preloadLexicons } from './src/utils/csv-loader';
import { AnalysisService } from './src/services/analysis';

preloadLexicons();

const tests = [
  {
    label: 'Positive English',
    text: 'The wash was great! The staff was very friendly and fast.',
    expect: 'positive',
  },
  {
    label: 'Positive Hiligaynon',
    text: 'Dasig gid kag linis ang wash! Maayo ang staff nila.',
    expect: 'positive',
  },
  {
    label: 'Negative English',
    text: 'So dirty and slow. The machine was broken and the staff was rude.',
    expect: 'negative',
  },
  {
    label: 'Negative Hiligaynon',
    text: 'Higko ang amon sasakyan pagkatapos. Bagal pa gid. Bastos ang staff.',
    expect: 'negative',
  },
  {
    label: 'Neutral / Mixed',
    text: 'Okay lang. Pwede na.',
    expect: 'neutral',
  },
  {
    label: 'Payment theme',
    text: 'Mahal gid ang presyo pero okay ang wash.',
    expect: 'Payment detected',
  },
  {
    label: 'Not in lexicon (no match)',
    text: 'blahblah xyz randomword',
    expect: 'neutral',
  },
];

console.log('\n══════════════════════════════════════════════════════');
console.log('  ANALYSIS ENGINE SMOKE TEST');
console.log('══════════════════════════════════════════════════════\n');

let passed = 0;
let failed = 0;

for (const t of tests) {
  const result = AnalysisService.analyzeFeedback(t.text);
  const sentimentOk = result.sentiment_category.includes(
    t.expect.replace(' detected', '')
  );
  const themeOk = t.label.includes('theme')
    ? Object.keys(result.detected_themes).length > 0
    : true;

  const ok = sentimentOk && themeOk;
  if (ok) passed++; else failed++;

  console.log(`${ok ? '✅' : '❌'} [${t.label}]`);
  console.log(`   Text    : "${t.text}"`);
  console.log(`   Score   : ${result.sentiment_score}`);
  console.log(`   Category: ${result.sentiment_category}  (expected: ${t.expect})`);
  console.log(`   Themes  : ${JSON.stringify(result.detected_themes)}`);
  console.log(`   Keywords: ${result.extracted_keywords.join(', ')}`);
  console.log();
}

console.log('══════════════════════════════════════════════════════');
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log('══════════════════════════════════════════════════════\n');
