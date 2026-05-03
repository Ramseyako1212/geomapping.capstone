import { getSentimentLexicon, getDescriptiveLexicon } from '../utils/csv-loader';

// ── VADER Import ─────────────────────────────────────────────────────────────
// VADER (Valence Aware Dictionary and sEntiment Reasoner)
// Built-in English sentiment lexicon with 7,500+ words.
// Reference: Hutto, C.J. & Gilbert, E.E. (2014)
const vader = require('vader-sentiment');

// ── Output Interface ─────────────────────────────────────────────────────────
// Kept identical so feedbacks.ts needs no changes.

export interface AnalysisOutput {
  sentiment_score: number;                                   // normalized [-1, +1]
  sentiment_category: 'very_negative' | 'negative' | 'neutral' | 'positive' | 'very_positive';
  extracted_keywords: string[];                              // words found in either lexicon
  complaint_categories: string[];                            // negative matched words
  compliment_categories: string[];                           // positive matched words
  detected_themes: Record<string, number>;                  // category → hit count
  complaint_themes: Record<string, number>;                 // category → negative hit count
  compliment_themes: Record<string, number>;                // category → positive hit count
}

// ── Tokenizer ────────────────────────────────────────────────────────────────

/**
 * Splits feedback text into clean lowercase tokens.
 * Handles English, Filipino, and Hiligaynon text (preserves letters and spaces).
 */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z\u00C0-\u024F\s]/g, ' ') // keep letters + accented chars
    .split(/\s+/)
    .filter(w => w.length > 0);
}

/**
 * Also extract 2-word phrases (bigrams) from the token list to match
 * multi-word lexicon entries like "nami gid", "dili maayo", "ok lang", etc.
 */
function buildNgrams(tokens: string[]): string[] {
  const unigrams = [...tokens];
  const bigrams: string[] = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return [...bigrams, ...unigrams]; // bigrams first for priority matching
}

// ── Main Analysis Service ─────────────────────────────────────────────────────

export class AnalysisService {
  /**
   * Hybrid Sentiment Analysis: VADER + CSV Lexicon Boost
   *
   * Architecture (matches capstone module spec):
   * ┌───────────────────────────────────┐
   * │  STEP 1: VADER Sentiment (English)│  ← vader-sentiment npm package
   * │  Returns compound score [-1, +1]  │     7,500+ English word lexicon
   * └───────────────┬───────────────────┘
   *                 │
   *                 ▼
   * ┌───────────────────────────────────┐
   * │  STEP 2: CSV Lexicon Boost        │  ← sentiment_lexicon.csv
   * │  (Hiligaynon / Tagalog / English) │     Adds local language scores
   * └───────────────┬───────────────────┘
   *                 │
   *                 ▼
   * ┌───────────────────────────────────┐
   * │  STEP 3: Descriptive Analysis     │  ← descriptive_lexicon.csv
   * │  Themes, Keywords, Complaints     │     Categories: Quality, Speed, etc.
   * └───────────────────────────────────┘
   *
   * Final Score = weighted blend of VADER + CSV
   * - If only English words present → VADER dominates (weight 0.7)
   * - If local language words found → CSV boost increases (weight up to 0.5)
   */
  static analyzeFeedback(text: string): AnalysisOutput {
    const sentimentLex = getSentimentLexicon();
    const descriptiveLex = getDescriptiveLexicon();

    const tokens = tokenize(text);
    const ngrams = buildNgrams(tokens);

    // ══════════════════════════════════════════════════════════════════════════
    //  STEP 1: VADER Sentiment Analysis (English)
    //  Uses the configured VADER-based sentiment setup as per module spec.
    // ══════════════════════════════════════════════════════════════════════════

    const vaderResult = vader.SentimentIntensityAnalyzer.polarity_scores(text);
    const vaderCompound: number = vaderResult.compound; // [-1, +1]

    // ══════════════════════════════════════════════════════════════════════════
    //  STEP 2: CSV Lexicon Boost (Hiligaynon / Tagalog / English)
    //  Scores local language words that VADER cannot understand.
    // ══════════════════════════════════════════════════════════════════════════

    let csvRawScore = 0;
    let csvMatchCount = 0;
    const positiveWords: string[] = [];
    const negativeWords: string[] = [];
    const matchedKeywords: string[] = [];

    for (const ngram of ngrams) {
      if (sentimentLex.has(ngram)) {
        const score = sentimentLex.get(ngram)!;
        csvRawScore += score;
        csvMatchCount++;
        matchedKeywords.push(ngram);

        if (score > 0) positiveWords.push(ngram);
        else if (score < 0) negativeWords.push(ngram);
      }
    }

    // Normalize CSV score to [-1, +1]
    const tokenCount = Math.max(1, tokens.length);
    const csvNormalized = Math.max(-1, Math.min(1, csvRawScore / tokenCount));

    // ══════════════════════════════════════════════════════════════════════════
    //  BLENDING: Weighted combination of VADER + CSV
    //
    //  - If CSV found local language matches → give CSV more weight
    //  - If no CSV matches → trust VADER fully (it handles English well)
    //  - This ensures VADER handles English reviews accurately while
    //    CSV fills in the gap for Hiligaynon/Tagalog words.
    // ══════════════════════════════════════════════════════════════════════════

    let finalScore: number;

    if (csvMatchCount === 0) {
      // Pure English review — VADER only
      finalScore = vaderCompound;
    } else if (vaderCompound === 0) {
      // VADER found nothing (pure local language review) — CSV only
      finalScore = csvNormalized;
    } else {
      // Mixed language — adaptive blending
      // The more local language words found, the more we trust CSV
      // csvRatio: what % of tokens matched our local lexicon
      const csvRatio = Math.min(1, csvMatchCount / tokenCount);
      // When csvRatio is high (many local words), CSV weight increases up to 0.7
      // When csvRatio is low (few local words), VADER weight stays dominant
      const csvWeight = 0.3 + (csvRatio * 0.4); // ranges from 0.3 to 0.7
      const vaderWeight = 1.0 - csvWeight;
      finalScore = (vaderCompound * vaderWeight) + (csvNormalized * csvWeight);
    }

    // Clamp to [-1, +1]
    finalScore = Math.max(-1, Math.min(1, finalScore));

    const sentimentCategory = this.classifySentiment(finalScore, csvRawScore, vaderCompound);

    // ══════════════════════════════════════════════════════════════════════════
    //  STEP 3: Descriptive Analysis (Theme Detection)
    //  Matches words to categories: Service Quality, Speed, Staff, etc.
    // ══════════════════════════════════════════════════════════════════════════

    const detectedThemes: Record<string, number> = {};
    const descriptiveMatched: string[] = [];

    for (const ngram of ngrams) {
      if (descriptiveLex.has(ngram)) {
        const category = descriptiveLex.get(ngram)!;
        detectedThemes[category] = (detectedThemes[category] || 0) + 1;
        descriptiveMatched.push(ngram);
      }
    }

    // Merge all keywords (sentiment + descriptive)
    const allKeywords = [...new Set([...matchedKeywords, ...descriptiveMatched])];

    // ── Debug Logging ────────────────────────────────────────────────────────
    console.log(
      `[analysis] text="${text.substring(0, 60)}…"`,
      `| VADER=${vaderCompound.toFixed(3)}`,
      `| CSV=${csvNormalized.toFixed(3)} (${csvMatchCount} matches)`,
      `| FINAL=${finalScore.toFixed(3)}`,
      `| category=${sentimentCategory}`,
      `| themes=${JSON.stringify(detectedThemes)}`
    );

    const complaintThemes: Record<string, number> = {};
    const complimentThemes: Record<string, number> = {};

    // Map keywords to themes for sentiment-specific grouping
    for (const word of negativeWords) {
      if (descriptiveLex.has(word)) {
        const cat = descriptiveLex.get(word)!;
        complaintThemes[cat] = (complaintThemes[cat] || 0) + 1;
      } else {
        complaintThemes['Other'] = (complaintThemes['Other'] || 0) + 1;
      }
    }

    for (const word of positiveWords) {
      if (descriptiveLex.has(word)) {
        const cat = descriptiveLex.get(word)!;
        complimentThemes[cat] = (complimentThemes[cat] || 0) + 1;
      } else {
        complimentThemes['Other'] = (complimentThemes['Other'] || 0) + 1;
      }
    }

    return {
      sentiment_score: parseFloat(finalScore.toFixed(4)),
      sentiment_category: sentimentCategory,
      extracted_keywords: allKeywords,
      complaint_categories: negativeWords,
      compliment_categories: positiveWords,
      detected_themes: detectedThemes,
      complaint_themes: complaintThemes,
      compliment_themes: complimentThemes,
    };
  }

  // ── Classifier ─────────────────────────────────────────────────────────────

  /**
   * Maps the final blended score to a sentiment category.
   *
   * Uses VADER compound score as a tiebreaker when the blended score
   * is near the neutral zone.
   *
   * Thresholds (final score):
   *   ≥  0.35  → very_positive
   *   ≥  0.05  → positive       (VADER standard threshold)
   *   > -0.05  → neutral        (VADER standard threshold)
   *   > -0.35  → negative
   *   ≤ -0.35  → very_negative
   */
  private static classifySentiment(
    finalScore: number,
    csvRawScore: number,
    vaderCompound: number
  ): AnalysisOutput['sentiment_category'] {
    if (finalScore >= 0.35) return 'very_positive';
    if (finalScore >= 0.05) return 'positive';
    if (finalScore <= -0.35) return 'very_negative';
    if (finalScore <= -0.05) return 'negative';

    // Near-neutral zone (-0.05 to +0.05): use tiebreakers
    if (vaderCompound > 0.05) return 'positive';
    if (vaderCompound < -0.05) return 'negative';
    if (csvRawScore > 0) return 'positive';
    if (csvRawScore < 0) return 'negative';

    return 'neutral';
  }
}
