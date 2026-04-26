// @ts-ignore
import vader from 'vader-sentiment';

export interface AnalysisOutput {
  sentiment_score: number;
  sentiment_category: 'very_negative' | 'negative' | 'neutral' | 'positive' | 'very_positive';
  extracted_keywords: string[];
  complaint_categories: string[];
  compliment_categories: string[];
  detected_themes: Record<string, number>;
}

const THEMES: Record<string, string[]> = {
  'Service Speed': ['fast', 'slow', 'quick', 'wait', 'waiting', 'speed', 'time', 'delay', 'minutes', 'hours'],
  'Cleaning Quality': ['clean', 'dirty', 'shiny', 'scratched', 'stain', 'soap', 'vacuum', 'dust', 'wash', 'spotless'],
  'Staff Behavior': ['rude', 'polite', 'friendly', 'staff', 'owner', 'professional', 'behavior', 'attitude', 'helpful'],
  'Pricing': ['price', 'expensive', 'cheap', 'worth', 'cost', 'overpriced', 'deal', 'discount', 'payment'],
  'Facility': ['bay', 'machine', 'equipment', 'water', 'self-service', 'comfort', 'waiting room', 'lounge'],
};

const NEGATIVE_KEYWORDS = [
  'slow', 'dirty', 'scratched', 'stain', 'rude', 'expensive', 'overpriced', 'delay', 'bad', 'poor', 
  'terrible', 'worst', 'machine broken', 'no soap', 'waste', 'not recommended'
];

const POSITIVE_KEYWORDS = [
  'fast', 'clean', 'shiny', 'polite', 'friendly', 'cheap', 'good', 'great', 'excellent', 
  'awesome', 'spotless', 'worth', 'pro', 'professional', 'recommended'
];

export class AnalysisService {
  /**
   * Analyze feedback text using VADER and custom descriptive analysis
   */
  static analyzeFeedback(text: string): AnalysisOutput {
    const intensity = vader.SentimentIntensityAnalyzer.polarity_scores(text);
    const score = intensity.compound; // between -1 and 1

    const category = this.mapSentimentCategory(score);
    const keywords = this.extractKeywords(text);
    const themes = this.detectThemes(text);
    const complaints = keywords.filter(k => NEGATIVE_KEYWORDS.includes(k));
    const compliments = keywords.filter(k => POSITIVE_KEYWORDS.includes(k));

    return {
      sentiment_score: score,
      sentiment_category: category,
      extracted_keywords: keywords,
      complaint_categories: complaints,
      compliment_categories: compliments,
      detected_themes: themes,
    };
  }

  private static mapSentimentCategory(score: number): AnalysisOutput['sentiment_category'] {
    if (score >= 0.5) return 'very_positive';
    if (score >= 0.05) return 'positive';
    if (score > -0.05) return 'neutral';
    if (score > -0.5) return 'negative';
    return 'very_negative';
  }

  private static extractKeywords(text: string): string[] {
    const words = text.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/);
    const combinedLexicon = [...NEGATIVE_KEYWORDS, ...POSITIVE_KEYWORDS];
    return words.filter(w => combinedLexicon.includes(w));
  }

  private static detectThemes(text: string): Record<string, number> {
    const lowered = text.toLowerCase();
    const results: Record<string, number> = {};

    for (const [theme, keywords] of Object.entries(THEMES)) {
      const matchCount = keywords.filter(k => lowered.includes(k)).length;
      if (matchCount > 0) {
        results[theme] = matchCount;
      }
    }

    return results;
  }
}
