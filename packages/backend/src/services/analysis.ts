import { getSentimentLexicon, getDescriptiveLexicon } from '../utils/csv-loader';

// ── VADER Import ─────────────────────────────────────────────────────────────
// VADER (Valence Aware Dictionary and sEntiment Reasoner)
// Built-in English sentiment lexicon with 7,500+ words.
// Reference: Hutto, C.J. & Gilbert, E.E. (2014)
const vader = require('vader-sentiment');

// ── Output Interface ─────────────────────────────────────────────────────────

export interface AnalysisOutput {
  sentiment_score: number;
  sentiment_category: 'very_negative' | 'negative' | 'neutral' | 'positive' | 'very_positive';
  extracted_keywords: string[];
  complaint_categories: string[];
  compliment_categories: string[];
  detected_themes: Record<string, number>;
  complaint_themes: Record<string, number>;
  compliment_themes: Record<string, number>;
}

/**
 * English tokens that VADER misreads when they appear in Hiligaynon/Tagalog sentences.
 * Only stripped from VADER input when the CSV lexicon matched local-language words.
 */
const VADER_FALSE_POSITIVE_WHEN_LOCAL = new Set([
  'nag', // aspect marker (e.g. "nag tinlo") vs English "nag/nagging"
  'negra', // local color/descriptor vs English slur lexicon entry in longer phrases
  'nagging',
  'nagged',
]);

// ── Tokenizer ────────────────────────────────────────────────────────────────

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z\u00C0-\u024F\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 0);
}

function buildNgrams(tokens: string[]): string[] {
  const unigrams = [...tokens];
  const bigrams: string[] = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return [...bigrams, ...unigrams];
}

function runVader(text: string): number {
  return vader.SentimentIntensityAnalyzer.polarity_scores(text).compound as number;
}

/** Re-score with Hiligaynon/Tagalog false-positive tokens removed for VADER only. */
function vaderWithLocalScrub(originalText: string, tokens: string[]): number {
  const scrubbed = tokens.filter((t) => !VADER_FALSE_POSITIVE_WHEN_LOCAL.has(t)).join(' ').trim();
  if (!scrubbed) return 0;
  return runVader(scrubbed);
}

function emojiRatingToPrior(emojiRating: string | null | undefined): number | null {
  if (!emojiRating) return null;
  const map: Record<string, number> = {
    Excellent: 0.85,
    Good: 0.5,
    Neutral: 0,
    Poor: -0.5,
    'Very Poor': -0.85,
  };
  const prior = map[emojiRating.trim()];
  return prior === undefined ? null : prior;
}

/** English / local payment complaints that may not hit descriptive_lexicon.csv yet. */
function inferPaymentComplaint(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(change|refund|overcharg|receipt|gcash|cash|peso|pesos|money|bayad|presyo|sukli|singil|billing)\b/.test(
      lower,
    ) ||
    /\b(no change|short change|my change|give change|exact change|wrong amount|didn't give)\b/.test(
      lower,
    )
  );
}

function applyEmojiBlend(
  textScore: number,
  emojiPrior: number,
  emojiLabel: string | null | undefined
): number {
  const textPositive = textScore > 0.05;
  const textNegative = textScore < -0.05;
  const emojiPositive = emojiPrior > 0;
  const emojiNegative = emojiPrior < 0;

  let wEmoji = 0.32;
  if (emojiPositive && textNegative) {
    // Customer picked happy emoji but English-centric text scored negative — trust emoji more
    wEmoji = 0.78;
  } else if (emojiNegative && textPositive) {
    wEmoji = 0.65;
  } else if (Math.abs(textScore - emojiPrior) > 0.4) {
    wEmoji = 0.55;
  }

  let blended = (1 - wEmoji) * textScore + wEmoji * emojiPrior;

  // Hard floors: Excellent/Good emoji should not classify as negative after blend
  const label = emojiLabel?.trim();
  if (label === 'Excellent' && blended < 0.08) blended = 0.35;
  if (label === 'Good' && blended < -0.02) blended = 0.12;
  if (label === 'Very Poor' && blended > -0.08) blended = -0.35;
  if (label === 'Poor' && blended > 0.02) blended = -0.12;

  return Math.max(-1, Math.min(1, blended));
}

export class AnalysisService {
  /**
   * Hybrid Sentiment Analysis: VADER + CSV Lexicon + optional emoji prior
   *
   * STEP 1 — VADER (English), with local false-positive scrub when CSV matches exist
   * STEP 2 — sentiment_lexicon.csv (Hiligaynon / Tagalog / English phrases)
   * STEP 3 — descriptive_lexicon.csv (themes: Service Quality, Speed, …)
   * STEP 4 — Blend customer emoji when it disagrees with text (code-switched reviews)
   */
  static analyzeFeedback(
    text: string,
    opts?: { emojiRating?: string | null }
  ): AnalysisOutput {
    const sentimentLex = getSentimentLexicon();
    const descriptiveLex = getDescriptiveLexicon();

    const tokens = tokenize(text);
    const ngrams = buildNgrams(tokens);

    // ── STEP 2 first (needed to know if we should scrub VADER) ───────────────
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

    const tokenCount = Math.max(1, tokens.length);
    const csvNormalized = Math.max(-1, Math.min(1, csvRawScore / tokenCount));

    // ── STEP 1: VADER ────────────────────────────────────────────────────────
    const vaderRaw = runVader(text);
    const vaderCompound =
      csvMatchCount > 0 ? vaderWithLocalScrub(text, tokens) : vaderRaw;

    // ── Blend VADER + CSV ────────────────────────────────────────────────────
    let finalScore: number;

    if (csvMatchCount === 0) {
      finalScore = vaderCompound;
    } else if (Math.abs(vaderCompound) < 0.01) {
      finalScore = csvNormalized;
    } else {
      const csvRatio = Math.min(1, csvMatchCount / tokenCount);
      const csvWeight = 0.35 + csvRatio * 0.45; // 0.35 – 0.80
      const vaderWeight = 1 - csvWeight;
      finalScore = vaderCompound * vaderWeight + csvNormalized * csvWeight;

      // Local praise + VADER false negative → do not let English noise win
      if (csvNormalized > 0.12 && vaderCompound < -0.08 && csvRawScore >= 2) {
        finalScore = Math.max(finalScore, csvNormalized * 0.9);
      }
    }

    finalScore = Math.max(-1, Math.min(1, finalScore));

    // ── STEP 4: Emoji prior ────────────────────────────────────────────────────
    const emojiPrior = emojiRatingToPrior(opts?.emojiRating);
    if (emojiPrior !== null && emojiPrior !== 0) {
      finalScore = applyEmojiBlend(finalScore, emojiPrior, opts?.emojiRating);
    }

    const sentimentCategory = this.classifySentiment(
      finalScore,
      csvRawScore,
      vaderCompound,
      opts?.emojiRating
    );

    // ── STEP 3: Themes ─────────────────────────────────────────────────────────
    const detectedThemes: Record<string, number> = {};
    const descriptiveMatched: string[] = [];

    for (const ngram of ngrams) {
      if (descriptiveLex.has(ngram)) {
        const category = descriptiveLex.get(ngram)!;
        detectedThemes[category] = (detectedThemes[category] || 0) + 1;
        descriptiveMatched.push(ngram);
      }
    }

    const allKeywords = [...new Set([...matchedKeywords, ...descriptiveMatched])];

    console.log(
      `[analysis] text="${text.substring(0, 60)}…"`,
      `| VADER=${vaderRaw.toFixed(3)} scrubbed=${vaderCompound.toFixed(3)}`,
      `| CSV=${csvNormalized.toFixed(3)} (${csvMatchCount} matches)`,
      `| emoji=${opts?.emojiRating ?? '—'}`,
      `| FINAL=${finalScore.toFixed(3)}`,
      `| category=${sentimentCategory}`
    );

    const complaintThemes: Record<string, number> = {};
    const complimentThemes: Record<string, number> = {};
    const tone = AnalysisService.themeToneFromSentiment(sentimentCategory, opts?.emojiRating);

    // Map descriptive themes (e.g. "staff") to complaint/compliment buckets using overall review tone.
    // Previously only sentiment-lexicon hits counted, so "staff" alone never reached Staff Behavior.
    for (const theme of Object.keys(detectedThemes)) {
      if (tone === 'complaint') {
        complaintThemes[theme] = 1;
      } else if (tone === 'compliment') {
        complimentThemes[theme] = 1;
      }
    }

    for (const word of negativeWords) {
      if (descriptiveLex.has(word)) continue;
      if (tone === 'complaint' || tone === 'neutral') {
        complaintThemes['Other'] = (complaintThemes['Other'] || 0) + 1;
      }
    }

    for (const word of positiveWords) {
      if (descriptiveLex.has(word)) continue;
      if (tone === 'compliment' || tone === 'neutral') {
        complimentThemes['Other'] = (complimentThemes['Other'] || 0) + 1;
      }
    }

    if (tone === 'complaint' && inferPaymentComplaint(text) && !complaintThemes['Payment']) {
      complaintThemes['Payment'] = 1;
      detectedThemes['Payment'] = 1;
    }

    // Written reviews with no topic lexicon hit still belong on a category card.
    // Complaints already fell through here; compliments used to vanish, so emoji-only
    // or generic praise never appeared under Booking & Experience.
    if (tone === 'complaint' && Object.keys(complaintThemes).length === 0 && text.trim().length > 0) {
      complaintThemes['Customer Experience'] = 1;
    }
    if (tone === 'compliment' && Object.keys(complimentThemes).length === 0) {
      complimentThemes['Customer Experience'] = 1;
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

  /** Sentiment from emoji only (no review text). */
  static analyzeFromEmoji(emojiRating: string): AnalysisOutput {
    const prior = emojiRatingToPrior(emojiRating) ?? 0;
    const category = this.classifySentiment(prior, 0, 0, emojiRating);
    const label = emojiRating.trim();
    const complimentThemes: Record<string, number> = {};
    const complaintThemes: Record<string, number> = {};
    const experienceTheme = 'Customer Experience';

    if (label === 'Excellent' || label === 'Good') {
      complimentThemes[experienceTheme] = 1;
    } else if (label === 'Poor' || label === 'Very Poor') {
      complaintThemes[experienceTheme] = 1;
    }

    return {
      sentiment_score: parseFloat(prior.toFixed(4)),
      sentiment_category: category,
      extracted_keywords: [],
      complaint_categories: [],
      compliment_categories: [],
      detected_themes: {},
      complaint_themes: complaintThemes,
      compliment_themes: complimentThemes,
    };
  }

  /** Whether detected themes should count as complaints or compliments on category cards. */
  static themeToneFromSentiment(
    sentimentCategory: AnalysisOutput['sentiment_category'],
    emojiRating?: string | null
  ): 'complaint' | 'compliment' | 'neutral' {
    if (sentimentCategory === 'very_negative' || sentimentCategory === 'negative') return 'complaint';
    if (sentimentCategory === 'very_positive' || sentimentCategory === 'positive') return 'compliment';

    const emoji = emojiRating?.trim();
    if (emoji === 'Very Poor' || emoji === 'Poor') return 'complaint';
    if (emoji === 'Excellent' || emoji === 'Good') return 'compliment';
    return 'neutral';
  }

  /** True when a review already has at least one category signal. */
  static hasThemeHits(
    complimentThemes?: Record<string, number> | null,
    complaintThemes?: Record<string, number> | null
  ): boolean {
    const hit = (t?: Record<string, number> | null) =>
      Object.values(t ?? {}).some((v) => (v as number) > 0);
    return hit(complimentThemes) || hit(complaintThemes);
  }

  /**
   * Stale or emoji-only rows can have sentiment but empty theme maps.
   * Put those on Customer Experience so category cards match the review count.
   */
  static backfillExperienceThemes<T extends {
    compliment_themes?: Record<string, number> | null;
    complaint_themes?: Record<string, number> | null;
    sentiment_category?: string | null;
    emoji_rating?: string | null;
  }>(row: T): T {
    if (this.hasThemeHits(row.compliment_themes, row.complaint_themes)) {
      return row;
    }
    const tone = this.themeToneFromSentiment(
      (row.sentiment_category as AnalysisOutput['sentiment_category']) || 'neutral',
      row.emoji_rating
    );
    if (tone === 'compliment') {
      row.compliment_themes = { ...(row.compliment_themes ?? {}), 'Customer Experience': 1 };
    } else if (tone === 'complaint') {
      row.complaint_themes = { ...(row.complaint_themes ?? {}), 'Customer Experience': 1 };
    }
    return row;
  }

  private static classifySentiment(
    finalScore: number,
    csvRawScore: number,
    vaderCompound: number,
    emojiRating?: string | null
  ): AnalysisOutput['sentiment_category'] {
    const emoji = emojiRating?.trim();

    // Mixed/neutral emoji: trust the customer unless text is strongly one-sided.
    if (emoji === 'Neutral') {
      if (finalScore >= 0.35) return 'very_positive';
      if (finalScore <= -0.35) return 'very_negative';
      return 'neutral';
    }

    if (finalScore >= 0.35) return 'very_positive';
    if (finalScore >= 0.05) return 'positive';
    if (finalScore <= -0.35) return 'very_negative';
    if (finalScore <= -0.05) return 'negative';

    if (emoji === 'Excellent' || emoji === 'Good') return 'positive';
    if (emoji === 'Very Poor' || emoji === 'Poor') return 'negative';

    if (vaderCompound > 0.05) return 'positive';
    if (vaderCompound < -0.05) return 'negative';
    if (csvRawScore > 0) return 'positive';
    if (csvRawScore < 0) return 'negative';

    return 'neutral';
  }
}
