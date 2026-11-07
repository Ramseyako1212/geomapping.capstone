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

test('WB08 Hiligaynon example: ka hinay mag giyo ka higko sang place is clearly negative', () => {
  preloadLexicons();
  const text = 'ka hinay mag giyo ka higko sang place';
  const result = AnalysisService.analyzeFeedback(text);

  assert.ok(result.sentiment_score < 0, `Expected negative score, got ${result.sentiment_score}`);
  assert.ok(
    ['negative', 'very_negative'].includes(result.sentiment_category),
    `Expected negative or very_negative, got ${result.sentiment_category}`
  );
  assert.ok(result.complaint_categories.includes('ka hinay mag giyo'));
  assert.ok(result.complaint_categories.includes('ka higko sang place'));
  assert.equal(result.complaint_themes['Service Speed'], 1);
  assert.equal(result.complaint_themes['Place Ambiance'], 1);
});

test('WB08 Hiligaynon negative comment is not overridden by Neutral emoji', () => {
  preloadLexicons();
  const text = 'ka hinay mag giyo ka higko sang place';
  const result = AnalysisService.analyzeFeedback(text, { emojiRating: 'Neutral' });

  assert.ok(result.sentiment_score < 0, `Expected negative score, got ${result.sentiment_score}`);
  assert.ok(
    ['negative', 'very_negative'].includes(result.sentiment_category),
    `Expected negative or very_negative, got ${result.sentiment_category}`
  );
  assert.notEqual(result.sentiment_category, 'neutral');
});

test('WB08 Hiligaynon service speed complaints: hinay ang service and ka hinay sang service', () => {
  preloadLexicons();
  const res1 = AnalysisService.analyzeFeedback('hinay ang service');
  assert.ok(res1.sentiment_score < 0);
  assert.ok(['negative', 'very_negative'].includes(res1.sentiment_category));
  assert.equal(res1.complaint_themes['Service Speed'], 1);

  const res2 = AnalysisService.analyzeFeedback('ka hinay sang service');
  assert.ok(res2.sentiment_score < 0);
  assert.ok(['negative', 'very_negative'].includes(res2.sentiment_category));
  assert.equal(res2.complaint_themes['Service Speed'], 1);
});

test('WB08 Hiligaynon place ambiance complaints: higko sang place and ka higko ang place', () => {
  preloadLexicons();
  const res1 = AnalysisService.analyzeFeedback('higko sang place');
  assert.ok(res1.sentiment_score < 0);
  assert.ok(['negative', 'very_negative'].includes(res1.sentiment_category));
  assert.equal(res1.complaint_themes['Place Ambiance'], 1);

  const res2 = AnalysisService.analyzeFeedback('ka higko ang place');
  assert.ok(res2.sentiment_score < 0);
  assert.ok(['negative', 'very_negative'].includes(res2.sentiment_category));
  assert.equal(res2.complaint_themes['Place Ambiance'], 1);
});

test('WB08 Hiligaynon positive review: matinlo gid kag madasig ang serbisyo', () => {
  preloadLexicons();
  const text = 'matinlo gid kag madasig ang serbisyo';
  const result = AnalysisService.analyzeFeedback(text);

  assert.ok(result.sentiment_score > 0, `Expected positive score, got ${result.sentiment_score}`);
  assert.ok(['positive', 'very_positive'].includes(result.sentiment_category));
});

test('WB08 Hiligaynon neutral comment is classified as neutral', () => {
  preloadLexicons();
  const text = 'nag pa carwash ako diri kaina';
  const result = AnalysisService.analyzeFeedback(text);

  assert.equal(result.sentiment_category, 'neutral');
  assert.equal(result.sentiment_score, 0);
});

test('WB08 positive comment with Neutral emoji remains positive', () => {
  preloadLexicons();
  const result1 = AnalysisService.analyzeFeedback('matinlo gid kag madasig ang serbisyo', {
    emojiRating: 'Neutral',
  });
  assert.ok(['positive', 'very_positive'].includes(result1.sentiment_category));
  assert.notEqual(result1.sentiment_category, 'neutral');

  const result2 = AnalysisService.analyzeFeedback('Fast wash, great service!', {
    emojiRating: 'Neutral',
  });
  assert.ok(['positive', 'very_positive'].includes(result2.sentiment_category));
  assert.notEqual(result2.sentiment_category, 'neutral');
});

test('WB08 negative comment with Neutral emoji remains negative', () => {
  preloadLexicons();
  const result = AnalysisService.analyzeFeedback('hinay ang service', {
    emojiRating: 'Neutral',
  });
  assert.ok(['negative', 'very_negative'].includes(result.sentiment_category));
  assert.notEqual(result.sentiment_category, 'neutral');
});

test('WB08 neutral comment + Very Poor emoji is NOT very_negative', () => {
  preloadLexicons();
  const result = AnalysisService.analyzeFeedback('nag pa carwash ako diri kaina', {
    emojiRating: 'Very Poor',
  });

  assert.notEqual(
    result.sentiment_category,
    'very_negative',
    'Neutral comment text with Very Poor emoji should NOT be classified as very_negative'
  );
  assert.equal(result.sentiment_category, 'negative');
});

test('WB08 prevents double-counting on overlapping multi-word phrases', () => {
  preloadLexicons();
  // "ka hinay" contains "hinay"; only "ka hinay" should be counted
  const res1 = AnalysisService.analyzeFeedback('ka hinay');
  assert.deepEqual(res1.complaint_categories, ['ka hinay']);
  assert.equal(res1.complaint_categories.length, 1);

  // "higko sang place" contains "higko"; only "higko sang place" should be counted
  const res2 = AnalysisService.analyzeFeedback('higko sang place');
  assert.deepEqual(res2.complaint_categories, ['higko sang place']);
  assert.equal(res2.complaint_categories.length, 1);
});

test('WB08 Hiligaynon complaint: ka lain sang service higko lng japon with Neutral emoji', () => {
  preloadLexicons();
  const text = 'ka lain sang service higko lng japon';
  const res = AnalysisService.analyzeFeedback(text, { emojiRating: 'Neutral' });

  assert.ok(res.sentiment_score < 0, `Expected negative score, got ${res.sentiment_score}`);
  assert.ok(['negative', 'very_negative'].includes(res.sentiment_category), `Expected negative category, got ${res.sentiment_category}`);
  assert.notEqual(res.sentiment_category, 'neutral');
  assert.equal(res.complaint_themes['Service Quality'], 1, 'Should be categorized under Service Quality complaints');
});

