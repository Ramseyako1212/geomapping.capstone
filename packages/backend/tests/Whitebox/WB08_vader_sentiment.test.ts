/**
 * WB08 — Real white-box test: VADER sentiment
 * Run: npm run test:wb08
 */
import { test } from '@jest/globals';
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

test('WB08 generic praise without topic words lands on Customer Experience', () => {
  preloadLexicons();
  const result = AnalysisService.analyzeFeedback('asdf qwer', { emojiRating: 'Excellent' });
  assert.equal(result.compliment_themes['Customer Experience'], 1);
});

test('WB08 emoji-only Excellent is tagged Customer Experience', () => {
  const result = AnalysisService.analyzeFromEmoji('Excellent');
  assert.equal(result.compliment_themes['Customer Experience'], 1);
});

test('WB08 backfill restores Excellent reviews that stored empty themes', () => {
  const row = AnalysisService.backfillExperienceThemes({
    sentiment_category: 'very_positive',
    emoji_rating: 'Excellent',
    compliment_themes: {},
    complaint_themes: {},
  });
  assert.equal(row.compliment_themes['Customer Experience'], 1);
});

test('WB08 backfill does not override an existing topic', () => {
  const row = AnalysisService.backfillExperienceThemes({
    sentiment_category: 'very_positive',
    emoji_rating: 'Excellent',
    compliment_themes: { Staff: 1 },
    complaint_themes: {},
  });
  assert.equal(row.compliment_themes['Staff'], 1);
  assert.equal(row.compliment_themes['Customer Experience'], undefined);
});
