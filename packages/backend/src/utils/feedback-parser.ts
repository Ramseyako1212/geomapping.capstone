/**
 * Categorized Feedback Parser & Aggregator
 * Handles extraction of 5-category ratings (Service Quality, Staff Performance,
 * Waiting Time & Scheduling, Shop Facilities, Recommendations) and checklist tags.
 */

export interface CategorizedFeedbackData {
  overall_rating: number;
  category_ratings: {
    service_quality?: number;
    staff_performance?: number;
    waiting_time?: number;
    facilities?: number;
    recommendations?: number;
    [key: string]: number | undefined;
  };
  specific_ratings?: Record<string, number>;
  positive_tags?: string[];
  issue_tags?: string[];
  vehicle_id?: string | null;
  vehicle_plate?: string | null;
}

export function parseCategorizedFeedback(rawText: string | null | undefined): {
  cleanText: string;
  categorized: CategorizedFeedbackData | null;
} {
  const str = String(rawText || '');
  const match = str.match(/\[CategorizedFeedback:\s*(\{.*?\})\]/s);
  if (!match) {
    return { cleanText: str.trim(), categorized: null };
  }

  try {
    const categorized = JSON.parse(match[1]) as CategorizedFeedbackData;
    const cleanText = str.replace(/\[CategorizedFeedback:\s*\{.*?\}\]\s*/s, '').trim();
    return { cleanText, categorized };
  } catch (_) {
    return { cleanText: str.trim(), categorized: null };
  }
}

export function computeCategorizedStats(feedbacks: Array<{ review_text?: string | null; emoji_rating?: string | null }>) {
  const categorySums: Record<string, { sum: number; count: number }> = {
    service_quality: { sum: 0, count: 0 },
    staff_performance: { sum: 0, count: 0 },
    waiting_time: { sum: 0, count: 0 },
    facilities: { sum: 0, count: 0 },
    recommendations: { sum: 0, count: 0 },
  };

  const positiveTagCounts: Record<string, number> = {};
  const issueTagCounts: Record<string, number> = {};
  let totalOverallSum = 0;
  let totalOverallCount = 0;

  for (const fb of feedbacks) {
    const { categorized } = parseCategorizedFeedback(fb.review_text);
    if (categorized) {
      if (categorized.overall_rating && categorized.overall_rating > 0) {
        totalOverallSum += categorized.overall_rating;
        totalOverallCount += 1;
      }

      for (const [cat, val] of Object.entries(categorized.category_ratings || {})) {
        if (typeof val === 'number' && val > 0) {
          if (!categorySums[cat]) categorySums[cat] = { sum: 0, count: 0 };
          categorySums[cat].sum += val;
          categorySums[cat].count += 1;
        }
      }

      for (const tag of categorized.positive_tags || []) {
        positiveTagCounts[tag] = (positiveTagCounts[tag] || 0) + 1;
      }
      for (const tag of categorized.issue_tags || []) {
        issueTagCounts[tag] = (issueTagCounts[tag] || 0) + 1;
      }
    } else if (fb.emoji_rating) {
      // Fallback from emoji rating for legacy reviews
      const score =
        fb.emoji_rating === 'Excellent'
          ? 5
          : fb.emoji_rating === 'Good'
          ? 4
          : fb.emoji_rating === 'Neutral'
          ? 3
          : fb.emoji_rating === 'Poor'
          ? 2
          : 1;
      totalOverallSum += score;
      totalOverallCount += 1;
    }
  }

  const categoryAverages: Record<string, number> = {};
  for (const [cat, data] of Object.entries(categorySums)) {
    categoryAverages[cat] = data.count > 0 ? Number((data.sum / data.count).toFixed(1)) : 0;
  }

  const overallAverage =
    totalOverallCount > 0 ? Number((totalOverallSum / totalOverallCount).toFixed(1)) : 0;

  return {
    overall_average: overallAverage,
    category_averages: categoryAverages,
    positive_tags_frequency: positiveTagCounts,
    issue_tags_frequency: issueTagCounts,
    total_reviews_evaluated: totalOverallCount,
  };
}
