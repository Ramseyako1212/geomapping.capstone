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
  is_conflict_overridden?: boolean;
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

interface LexiconMatch<T> {
  phrase: string;
  value: T;
  startIndex: number;
  endIndex: number;
}

/**
 * Longest-match / phrase-priority tokenizer.
 * Scans tokens with a sliding window (from maxWindow down to 1).
 * When a multi-word phrase matches, it consumes all tokens in the phrase
 * so sub-words are not double-counted (e.g. "ka hinay" does not also match "hinay",
 * and "higko sang place" does not also match "higko").
 */
function matchLongestPhrases<T>(
  tokens: string[],
  lexicon: Map<string, T>,
  maxWindow: number = 6
): LexiconMatch<T>[] {
  const matches: LexiconMatch<T>[] = [];
  let i = 0;
  while (i < tokens.length) {
    let matched = false;
    const maxLen = Math.min(maxWindow, tokens.length - i);
    for (let len = maxLen; len >= 1; len--) {
      const phrase = tokens.slice(i, i + len).join(' ');
      if (lexicon.has(phrase)) {
        matches.push({
          phrase,
          value: lexicon.get(phrase)!,
          startIndex: i,
          endIndex: i + len,
        });
        i += len; // Jump past the entire matched phrase to prevent double-counting
        matched = true;
        break;
      }
    }
    if (!matched) {
      i++;
    }
  }
  return matches;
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
  emojiLabel: string | null | undefined,
  isClearlyNegative: boolean,
  isClearlyPositive: boolean
): number {
  const label = emojiLabel?.trim();

  // If text is clearly negative, do NOT let emoji override it
  if (isClearlyNegative) {
    if (emojiPrior >= 0) {
      // User selected Neutral (0) or Positive (>0) emoji, but text has clear negative complaint:
      // CONTRADICTION NOISE SUPPRESSION: Discard emoji (0% weight). 100% Text Score (guaranteed negative).
      return Math.min(-0.25, textScore);
    }
    // Negative emoji + negative text reinforce
    return Math.min(textScore, textScore * 0.70 + emojiPrior * 0.30);
  }

  // If text is clearly positive, do NOT let emoji override it
  if (isClearlyPositive) {
    if (emojiPrior <= 0) {
      // User selected Neutral (0) or Negative (<0) emoji, but text has clear positive praise:
      // CONTRADICTION NOISE SUPPRESSION: Discard emoji (0% weight). 100% Text Score (guaranteed positive).
      return Math.max(0.25, textScore);
    }
    // Positive emoji + positive text reinforce
    return Math.max(textScore, textScore * 0.70 + emojiPrior * 0.30);
  }

  // When text is neutral/ambiguous (e.g. "nag pa carwash ako diri kaina" or "asdf qwer"):
  let wEmoji = 0.40;
  let blended = (1 - wEmoji) * textScore + wEmoji * emojiPrior;

  // IMPORTANT: For neutral text + Very Poor emoji, clamp so it is 'negative', NOT 'very_negative'
  if (label === 'Very Poor') {
    blended = Math.max(-0.30, Math.min(-0.18, blended));
  } else if (label === 'Poor') {
    blended = Math.max(-0.20, Math.min(-0.10, blended));
  } else if (label === 'Excellent') {
    if (blended < 0.35) blended = 0.40;
  } else if (label === 'Good') {
    if (blended < 0.10) blended = 0.20;
  }

  return Math.max(-1, Math.min(1, blended));
}

export class AnalysisService {
  /**
   * Hybrid Sentiment Analysis: VADER + CSV Lexicon + optional emoji prior
   *
   * STEP 1 — VADER (English), with local false-positive scrub when CSV matches exist
   * STEP 2 — sentiment_lexicon.csv (Hiligaynon / Tagalog / English phrases) with longest-match phrase priority
   * STEP 3 — descriptive_lexicon.csv (themes: Service Quality, Speed, …)
   * STEP 4 — Comment text takes primary priority; emoji blended secondary
   */
  static analyzeFeedback(
    text: string,
    opts?: { emojiRating?: string | null }
  ): AnalysisOutput {
    const sentimentLex = getSentimentLexicon();
    const descriptiveLex = getDescriptiveLexicon();

    const tokens = tokenize(text);

    // ── STEP 2 first: Longest-match phrase detection (prevents double-counting) ─
    const sentimentMatches = matchLongestPhrases(tokens, sentimentLex);

    let csvRawScore = 0;
    const positiveWords: string[] = [];
    const negativeWords: string[] = [];
    const matchedKeywords: string[] = [];

    for (const match of sentimentMatches) {
      csvRawScore += match.value;
      matchedKeywords.push(match.phrase);
      if (match.value > 0) positiveWords.push(match.phrase);
      else if (match.value < 0) negativeWords.push(match.phrase);
    }

    const csvMatchCount = sentimentMatches.length;
    const tokenCount = Math.max(1, tokens.length);
    const csvNormalized = Math.max(-1, Math.min(1, csvRawScore / tokenCount));

    // ── STEP 1: VADER ────────────────────────────────────────────────────────
    const vaderRaw = runVader(text);
    const vaderCompound = vaderWithLocalScrub(text, tokens);

    // ── Blend VADER + CSV ────────────────────────────────────────────────────
    // Dialect custom lexicon takes priority over VADER for Hiligaynon / local text
    let textScore: number;

    if (csvMatchCount === 0) {
      textScore = vaderCompound;
    } else if (Math.abs(vaderCompound) < 0.05) {
      // VADER detected nothing (Hiligaynon text) -> CSV lexicon has 100% priority
      textScore = csvNormalized;
    } else {
      const csvRatio = Math.min(1, csvMatchCount / tokenCount);
      const csvWeight = Math.max(0.70, 0.45 + csvRatio * 0.45);
      const vaderWeight = 1 - csvWeight;

      // If CSV and VADER conflict (e.g. Hiligaynon complaint misread by English VADER):
      if ((csvRawScore < 0 && vaderCompound > 0) || (csvRawScore > 0 && vaderCompound < 0)) {
        textScore = csvNormalized * 0.85 + vaderCompound * 0.15;
      } else {
        textScore = vaderCompound * vaderWeight + csvNormalized * csvWeight;
      }
    }

    textScore = Math.max(-1, Math.min(1, textScore));

    // Identify clear sentiment signals
    const hasStrongNegative = sentimentMatches.some(m => m.value <= -2) || vaderCompound <= -0.45;
    const hasStrongPositive = sentimentMatches.some(m => m.value >= 2) || vaderCompound >= 0.45;
    const isClearlyNegative =
      hasStrongNegative ||
      (negativeWords.length > 0 && positiveWords.length === 0 && (csvRawScore <= -1 || textScore < -0.05)) ||
      (textScore <= -0.10 && negativeWords.length > 0 && positiveWords.length === 0) ||
      (csvRawScore <= -2 && positiveWords.length === 0);
    const isClearlyPositive =
      hasStrongPositive ||
      (positiveWords.length > 0 && negativeWords.length === 0 && (csvRawScore >= 1 || textScore > 0.05)) ||
      (textScore >= 0.10 && positiveWords.length > 0 && negativeWords.length === 0) ||
      (csvRawScore >= 2 && negativeWords.length === 0);

    // ── STEP 4: Emoji prior ────────────────────────────────────────────────────
    let finalScore = textScore;
    const emojiPrior = emojiRatingToPrior(opts?.emojiRating);
    if (emojiPrior !== null) {
      finalScore = applyEmojiBlend(
        textScore,
        emojiPrior,
        opts?.emojiRating,
        isClearlyNegative,
        isClearlyPositive
      );
    }

    const sentimentCategory = this.classifySentiment(
      finalScore,
      csvRawScore,
      vaderCompound,
      opts?.emojiRating,
      {
        isClearlyNegative,
        isClearlyPositive,
        hasStrongNegative,
        hasStrongPositive,
        negativeWordsCount: negativeWords.length,
        positiveWordsCount: positiveWords.length,
      }
    );

    // ── STEP 3: Themes ─────────────────────────────────────────────────────────
    const detectedThemes: Record<string, number> = {};
    const descriptiveMatched: string[] = [];
    const descriptiveMatches = matchLongestPhrases(tokens, descriptiveLex);

    for (const match of descriptiveMatches) {
      const category = match.value;
      detectedThemes[category] = (detectedThemes[category] || 0) + 1;
      descriptiveMatched.push(match.phrase);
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
    const tone = AnalysisService.themeToneFromSentiment(
      sentimentCategory,
      opts?.emojiRating,
      negativeWords.length > 0,
      positiveWords.length > 0
    );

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

    const isConflictOverridden =
      (isClearlyNegative && emojiPrior !== null && emojiPrior >= 0) ||
      (isClearlyPositive && emojiPrior !== null && emojiPrior <= 0);

    return {
      sentiment_score: parseFloat(finalScore.toFixed(4)),
      sentiment_category: sentimentCategory,
      extracted_keywords: allKeywords,
      complaint_categories: negativeWords,
      compliment_categories: positiveWords,
      detected_themes: detectedThemes,
      complaint_themes: complaintThemes,
      compliment_themes: complimentThemes,
      is_conflict_overridden: isConflictOverridden,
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
    emojiRating?: string | null,
    hasNegativeComplaintWords: boolean = false,
    hasPositiveWords: boolean = false
  ): 'complaint' | 'compliment' | 'neutral' {
    if (sentimentCategory === 'very_negative' || sentimentCategory === 'negative') return 'complaint';
    if (sentimentCategory === 'very_positive' || sentimentCategory === 'positive') return 'compliment';

    // If text specifically contains negative complaint keywords with no praise,
    // ensure topics route to complaints even if overall rating is ambiguous.
    if (hasNegativeComplaintWords && !hasPositiveWords) return 'complaint';
    if (hasPositiveWords && !hasNegativeComplaintWords) return 'compliment';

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
    emojiRating?: string | null,
    context?: {
      isClearlyNegative?: boolean;
      isClearlyPositive?: boolean;
      hasStrongNegative?: boolean;
      hasStrongPositive?: boolean;
      negativeWordsCount?: number;
      positiveWordsCount?: number;
    }
  ): AnalysisOutput['sentiment_category'] {
    const emoji = emojiRating?.trim();

    // 1. Clearly negative text (text priority over emoji):
    // If the comment contains clearly negative sentiment, classify as Negative/Very Negative,
    // even if user selected Neutral (😐) or positive emoji.
    if (context?.isClearlyNegative) {
      if (
        finalScore <= -0.35 ||
        csvRawScore <= -3 ||
        (context.hasStrongNegative && (context.negativeWordsCount ?? 0) >= 2)
      ) {
        return 'very_negative';
      }
      return 'negative';
    }

    // 2. Clearly positive text (text priority over emoji):
    // If the comment contains clearly positive sentiment, classify as Positive/Very Positive,
    // even if user selected Neutral (😐) or negative emoji.
    if (context?.isClearlyPositive) {
      if (
        finalScore >= 0.35 ||
        csvRawScore >= 3 ||
        (context.hasStrongPositive && (context.positiveWordsCount ?? 0) >= 2)
      ) {
        return 'very_positive';
      }
      return 'positive';
    }

    // 3. User selected Neutral emoji and text is not clearly one-sided:
    if (emoji === 'Neutral') {
      if (finalScore >= 0.35) return 'very_positive';
      if (finalScore >= 0.12) return 'positive';
      if (finalScore <= -0.35) return 'very_negative';
      if (finalScore <= -0.12) return 'negative';
      return 'neutral';
    }

    if (finalScore >= 0.35) return 'very_positive';
    if (finalScore >= 0.05) return 'positive';
    if (finalScore <= -0.35) return 'very_negative';
    if (finalScore <= -0.05) return 'negative';

    // 5. Fallback to emoji when text is neutral / empty:
    if (emoji === 'Excellent') return 'very_positive';
    if (emoji === 'Good') return 'positive';
    if (emoji === 'Poor') return 'negative';
    if (emoji === 'Very Poor') return 'negative'; // Neutral comment + Very Poor -> negative, not very_negative

    // 6. Secondary text signals
    if (vaderCompound > 0.05) return 'positive';
    if (vaderCompound < -0.05) return 'negative';
    if (csvRawScore > 0) return 'positive';
    if (csvRawScore < 0) return 'negative';

    return 'neutral';
  }
}
