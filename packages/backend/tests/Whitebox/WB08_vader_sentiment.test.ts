/**
 * WB08 — Real white-box test: VADER sentiment
 * Run: npm run test:wb08
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preloadLexicons } from '../../src/utils/csv-loader';
import { AnalysisService } from '../../src/services/analysis';

test('WB08 VADER sentiment classifies positive review text', () => {
  preloadLexicons();
  const text = 'Fast wash, great service!';
  const result = AnalysisService.analyzeFeedback(text);

  assert.ok(result.sentiment_score > 0);
  assert.ok(['positive', 'very_positive'].includes(result.sentiment_category));
});
