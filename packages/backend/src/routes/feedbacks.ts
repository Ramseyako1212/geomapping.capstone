import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { SubmitFeedbackSchema } from '../validators/schemas';
import { AnalysisService, type AnalysisOutput } from '../services/analysis';
import { getCustomerIdForUser, getOwnerShopIdForUser } from '../utils/ownership';
import {
  FEEDBACK_APPOINTMENT_ID_SETUP_HINT,
  isAppointmentIdColumnMissing,
} from '../utils/feedback-linkage';
import { AuditService } from '../services/audit';
import { parseCategorizedFeedback, computeCategorizedStats } from '../utils/feedback-parser';

const router = Router();

// ═══════════════════════════════════════════════════════════════════════════
// CUSTOMER: Submit Feedback
// ═══════════════════════════════════════════════════════════════════════════
router.post(
  '/',
  authMiddleware,
  roleMiddleware(['customer']),
  validateRequest(SubmitFeedbackSchema),
  async (req: Request, res: Response) => {
  try {
    const customer_id = await getCustomerIdForUser(req.user!.user_id);
    if (!customer_id) return res.status(404).json({ error: 'Customer profile not found' });

    let {
      service_record_id,
      shop_id,
      emoji_rating,
      overall_rating,
      review_text,
      category_ratings,
      specific_ratings,
      positive_tags,
      issue_tags,
      vehicle_id,
      vehicle_plate,
      appointment_id: explicitApptId,
    } = req.body;
    let appointmentId: string | null = explicitApptId || null;

    if (!service_record_id || !shop_id) {
      return res.status(400).json({ error: 'service_record_id and shop_id are required' });
    }

    if (!emoji_rating) {
      const r = overall_rating || 5;
      if (r >= 5) emoji_rating = 'Excellent';
      else if (r === 4) emoji_rating = 'Good';
      else if (r === 3) emoji_rating = 'Neutral';
      else if (r === 2) emoji_rating = 'Poor';
      else emoji_rating = 'Very Poor';
    }

    if (service_record_id.startsWith('pending_')) {
      appointmentId = service_record_id.replace('pending_', '');
    }

    // ── Verify service_record_id exists (non-pending IDs may still be invalid) ──
    if (!service_record_id.startsWith('pending_')) {
      const { data: existingRec } = await supabase
        .from('service_records')
        .select('service_record_id')
        .eq('service_record_id', service_record_id)
        .maybeSingle();

      // If the ID doesn't exist in service_records, treat it as a pending appointment_id
      if (!existingRec) {
        console.log(`[Feedback] service_record_id ${service_record_id} not found in service_records, treating as appointment_id for recovery`);
        if (!appointmentId) {
          appointmentId = service_record_id;
        }
        service_record_id = `pending_${service_record_id}`;
      }
    }

    // ── Placeholder ID Recovery ──
    // If we receive a placeholder ID (e.g., 'pending_123'), we find the REAL service_record
    if (service_record_id.startsWith('pending_')) {
      const apptId = appointmentId!;
      console.log(`[Feedback Recovery] Resolving placeholder for Appt ${apptId}...`);

      // 1. Try to find via queue link
      const { data: queueLink } = await supabase
        .from('queue')
        .select('queue_id')
        .eq('appointment_id', apptId)
        .maybeSingle();

      if (queueLink) {
        const { data: svcRec } = await supabase
          .from('service_records')
          .select('service_record_id')
          .eq('queue_id', queueLink.queue_id)
          .maybeSingle();

        if (svcRec) {
          service_record_id = svcRec.service_record_id;
          console.log(`[Feedback Recovery] Found real ID: ${service_record_id}`);
        }
      }

      // Do NOT fall back to "latest service_record for this customer at this shop":
      // that attaches reviews to the wrong visit when queue→service resolution fails,
      // so customers never see "Review Submitted" and owners see misleading ratings.
    }

    // At this point, if the ID is still pending, no real service record exists yet.
    // Since service_record_id is now nullable in the DB, we save without it.
    const finalServiceRecordId: string | null = service_record_id.startsWith('pending_')
      ? null
      : service_record_id;

    console.log(
      `[Feedback] Saving with service_record_id: ${finalServiceRecordId ?? 'null (unlinked)'}, appointment_id: ${appointmentId ?? 'none'}`,
    );

    if (appointmentId) {
      const { data: existingApptReview, error: existingErr } = await supabase
        .from('feedbacks')
        .select('feedback_id')
        .eq('appointment_id', appointmentId)
        .maybeSingle();

      if (!isAppointmentIdColumnMissing(existingErr) && existingApptReview) {
        return res.status(409).json({ error: 'Feedback already submitted for this booking' });
      }
    }

    // 1. Save feedback
    let feedbackData: any;
    let fbErr: any;
    let appointmentIdUnsupported = false;

    const cleanCustomerText = (review_text || '')
      .replace(/\[CategorizedFeedback:.*?\]\s*/gs, '')
      .trim();

    let finalStoredReviewText = cleanCustomerText;
    let categorizedBlob: any = null;

    if (
      category_ratings ||
      specific_ratings ||
      positive_tags ||
      issue_tags ||
      overall_rating ||
      vehicle_plate ||
      vehicle_id
    ) {
      const defaultOverall =
        emoji_rating === 'Excellent'
          ? 5
          : emoji_rating === 'Good'
          ? 4
          : emoji_rating === 'Neutral'
          ? 3
          : emoji_rating === 'Poor'
          ? 2
          : 1;

      categorizedBlob = {
        overall_rating: overall_rating || defaultOverall,
        category_ratings: category_ratings || {},
        specific_ratings: specific_ratings || {},
        positive_tags: positive_tags || [],
        issue_tags: issue_tags || [],
        vehicle_id: vehicle_id || null,
        vehicle_plate: vehicle_plate || null,
      };
      finalStoredReviewText = `[CategorizedFeedback: ${JSON.stringify(categorizedBlob)}]\n${cleanCustomerText}`.trim();
    }

    const feedbackPayload = {
      customer_id,
      shop_id,
      emoji_rating,
      review_text: finalStoredReviewText,
      ...(appointmentId ? { appointment_id: appointmentId } : {}),
    };

    const saveFeedback = async (payload: Record<string, unknown>) => {
      if (finalServiceRecordId) {
        return supabase
          .from('feedbacks')
          .upsert(
            {
              ...payload,
              service_record_id: finalServiceRecordId,
            },
            { onConflict: 'service_record_id' },
          )
          .select()
          .single();
      }
      return supabase.from('feedbacks').insert(payload).select().single();
    };

    let result = await saveFeedback(feedbackPayload);
    if (isAppointmentIdColumnMissing(result.error) && appointmentId) {
      appointmentIdUnsupported = true;
      const withoutAppt = { ...feedbackPayload };
      delete (withoutAppt as { appointment_id?: string }).appointment_id;
      result = await saveFeedback(withoutAppt);
    }
    feedbackData = result.data;
    fbErr = result.error;

    const feedback = feedbackData;

    if (fbErr) {
      if (fbErr.code === '23505') return res.status(409).json({ error: 'Feedback already submitted for this service' });
      throw fbErr;
    }

    void AuditService.logActivity(req.user!.user_id, 'customer', 'FEEDBACK_SUBMITTED', {
      targetId: shop_id,
      targetType: 'shop_profiles',
      details: {
        shop_id,
        service_record_id,
        emoji_rating: emoji_rating ?? null,
        has_review: Boolean(cleanCustomerText),
        has_categorized_ratings: Boolean(categorizedBlob),
      },
    });

    // 2. Run sentiment analysis (text + emoji, or emoji-only)
    let analysis: any = null;
    const trimmedText = cleanCustomerText;
    try {
      if (trimmedText.length > 0) {
        analysis = AnalysisService.analyzeFeedback(trimmedText, {
          emojiRating: emoji_rating,
        });
      } else if (emoji_rating) {
        analysis = AnalysisService.analyzeFromEmoji(emoji_rating);
      }

      if (analysis) {
        const { error: analErr } = await supabase
          .from('analysis_results')
          .insert({
            feedback_id: feedback.feedback_id,
            shop_id,
            extracted_keywords: analysis.extracted_keywords,
            detected_themes: analysis.detected_themes,
            complaint_categories: analysis.complaint_categories,
            compliment_categories: analysis.compliment_categories,
            sentiment_score: analysis.sentiment_score,
            sentiment_category: analysis.sentiment_category,
            complaint_themes: analysis.complaint_themes,
            compliment_themes: analysis.compliment_themes,
          });

        if (analErr) console.error('Analysis save error:', analErr);
      }
    } catch (e) {
      console.error('Analysis runtime error:', e);
    }

    return res.status(201).json({
      status: 'success',
      data: {
        ...feedback,
        review_text: cleanCustomerText,
        categorized: categorizedBlob,
        analysis,
      },
      ...(appointmentIdUnsupported
        ? { setup_hint: FEEDBACK_APPOINTMENT_ID_SETUP_HINT }
        : {}),
    });
  } catch (error: any) {
    console.error('Submit feedback error:', error);
    return res.status(500).json({ error: error.message || 'Failed to submit feedback' });
  }
});

const INSIGHT_THEME_KEYS = [
  'Staff Behavior',
  'Service Quality',
  'Service Speed',
  'Payment',
  'Shop Facility',
  'Place Ambiance',
  'Booking & Queue',
  'Customer Experience',
  'Other',
] as const;

type InsightReviewSnippet = {
  feedback_id: string;
  customer_name: string | null;
  emoji_rating: string | null;
  review_text: string | null;
  submitted_at: string;
  sentiment_category: string | null;
  tone: 'compliment' | 'complaint';
  matched_themes: string[];
  matched_keywords: string[];
};

function customerNameFromRow(
  row: {
    customer_id?: string;
    customer_profile?: { full_name?: string } | { full_name?: string }[] | null;
  },
  nameByCustomerId?: Map<string, string>
): string | null {
  const cp = row.customer_profile;
  if (cp) {
    if (Array.isArray(cp)) {
      const n = cp[0]?.full_name?.trim();
      if (n) return n;
    } else {
      const n = cp.full_name?.trim();
      if (n) return n;
    }
  }
  const cid = row.customer_id;
  if (cid && nameByCustomerId?.has(cid)) {
    return nameByCustomerId.get(cid) ?? null;
  }
  return null;
}

async function loadCustomerNameMap(customerIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const ids = [...new Set(customerIds.filter(Boolean))];
  if (ids.length === 0) return map;

  const { data } = await supabase
    .from('customer_profile')
    .select('customer_id, full_name')
    .in('customer_id', ids);

  for (const p of data ?? []) {
    const name = (p.full_name as string)?.trim();
    if (name) map.set(p.customer_id as string, name);
  }
  return map;
}

function buildCategoryComments(
  rows: Array<{
    feedback_id: string;
    customer_id?: string;
    emoji_rating: string | null;
    review_text: string | null;
    submitted_at: string;
    analysis_results: unknown;
    customer_profile?: { full_name?: string } | { full_name?: string }[] | null;
  }>,
  nameByCustomerId?: Map<string, string>
): Record<string, { compliments: InsightReviewSnippet[]; complaints: InsightReviewSnippet[] }> {
  const out: Record<string, { compliments: InsightReviewSnippet[]; complaints: InsightReviewSnippet[] }> =
    {};
  for (const key of INSIGHT_THEME_KEYS) {
    out[key] = { compliments: [], complaints: [] };
  }

  for (const row of rows) {
    const ar = Array.isArray(row.analysis_results)
      ? (row.analysis_results[0] as Record<string, unknown> | undefined)
      : (row.analysis_results as Record<string, unknown> | null);

    const filled = AnalysisService.backfillExperienceThemes({
      complaint_themes: { ...(((ar?.complaint_themes ?? {}) as Record<string, number>)) },
      compliment_themes: { ...(((ar?.compliment_themes ?? {}) as Record<string, number>)) },
      sentiment_category: (ar?.sentiment_category as string) ?? null,
      emoji_rating: row.emoji_rating,
    });
    const complaintThemes = filled.complaint_themes ?? {};
    const complimentThemes = filled.compliment_themes ?? {};
    const complimentKeywords = ((ar?.compliment_categories as string[]) ?? []).filter(Boolean);
    const complaintKeywords = ((ar?.complaint_categories as string[]) ?? []).filter(Boolean);
    const customerName = customerNameFromRow(row, nameByCustomerId);

    for (const theme of INSIGHT_THEME_KEYS) {
      if ((complimentThemes[theme] ?? 0) > 0) {
        out[theme].compliments.push({
          feedback_id: row.feedback_id,
          customer_name: customerName,
          emoji_rating: row.emoji_rating,
          review_text: row.review_text,
          submitted_at: row.submitted_at,
          sentiment_category: (ar?.sentiment_category as string) ?? null,
          tone: 'compliment',
          matched_themes: [theme],
          matched_keywords: complimentKeywords.slice(0, 12),
        });
      }
      if ((complaintThemes[theme] ?? 0) > 0) {
        out[theme].complaints.push({
          feedback_id: row.feedback_id,
          customer_name: customerName,
          emoji_rating: row.emoji_rating,
          review_text: row.review_text,
          submitted_at: row.submitted_at,
          sentiment_category: (ar?.sentiment_category as string) ?? null,
          tone: 'complaint',
          matched_themes: [theme],
          matched_keywords: complaintKeywords.slice(0, 12),
        });
      }
    }
  }

  return out;
}

function analysisRowForDb(shop_id: string, feedback_id: string, analysis: AnalysisOutput) {
  return {
    feedback_id,
    shop_id,
    extracted_keywords: analysis.extracted_keywords,
    detected_themes: analysis.detected_themes,
    complaint_categories: analysis.complaint_categories,
    compliment_categories: analysis.compliment_categories,
    sentiment_score: analysis.sentiment_score,
    sentiment_category: analysis.sentiment_category,
    complaint_themes: analysis.complaint_themes,
    compliment_themes: analysis.compliment_themes,
    analyzed_at: new Date().toISOString(),
  };
}

async function runFeedbackAnalysis(
  review_text: string | null | undefined,
  emoji_rating: string | null | undefined
): Promise<AnalysisOutput | null> {
  const trimmedText = review_text?.trim() ?? '';
  if (trimmedText.length > 0) {
    return AnalysisService.analyzeFeedback(trimmedText, { emojiRating: emoji_rating });
  }
  if (emoji_rating) {
    return AnalysisService.analyzeFromEmoji(emoji_rating);
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// OWNER: Re-run AI analysis on all shop feedback (fixes category tagging)
// ═══════════════════════════════════════════════════════════════════════════
router.post(
  '/reanalyze',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopIdForUser(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const { data: rows, error } = await supabase
        .from('feedbacks')
        .select('feedback_id, review_text, emoji_rating')
        .eq('shop_id', shop_id);

      if (error) throw error;

      let updated = 0;
      for (const row of rows ?? []) {
        const analysis = await runFeedbackAnalysis(row.review_text, row.emoji_rating);
        if (!analysis) continue;

        const { error: upsertErr } = await supabase
          .from('analysis_results')
          .upsert(analysisRowForDb(shop_id, row.feedback_id, analysis), { onConflict: 'feedback_id' });

        if (upsertErr) {
          console.error('[reanalyze] upsert failed:', upsertErr.message, row.feedback_id);
          continue;
        }
        updated += 1;
      }

      res.json({ shop_id, updated, total: (rows ?? []).length });
    } catch (error: any) {
      console.error('Reanalyze feedback error:', error);
      res.status(500).json({ error: error.message || 'Failed to reanalyze feedback' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// OWNER: Get Feedback Insights
// ═══════════════════════════════════════════════════════════════════════════
router.get('/insights', authMiddleware, roleMiddleware(['owner']), async (req: Request, res: Response) => {
  try {
    const shop_id = await getOwnerShopIdForUser(req.user!.user_id);
    if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

    // Fetch analysis results
    const { data: results, error } = await supabase
      .from('analysis_results')
      .select('sentiment_category, detected_themes, complaint_themes, compliment_themes')
      .eq('shop_id', shop_id);

    if (error) throw error;

    // Feedbacks + analysis (for per-category customer comments)
    const feedbackSelectWithProfile = `
        feedback_id,
        customer_id,
        emoji_rating,
        review_text,
        submitted_at,
        customer_profile (
          full_name
        ),
        analysis_results (
          sentiment_category,
          complaint_themes,
          compliment_themes,
          compliment_categories,
          complaint_categories,
          detected_themes
        )
      `;
    const feedbackSelectBase = `
        feedback_id,
        customer_id,
        emoji_rating,
        review_text,
        submitted_at,
        analysis_results (
          sentiment_category,
          complaint_themes,
          compliment_themes,
          compliment_categories,
          complaint_categories,
          detected_themes
        )
      `;

    let feedbackRows: any[] | null = null;
    const withProfile = await supabase
      .from('feedbacks')
      .select(feedbackSelectWithProfile)
      .eq('shop_id', shop_id)
      .order('submitted_at', { ascending: false })
      .limit(80);

    if (withProfile.error) {
      console.warn('[insights] feedbacks+profile query failed, retrying without profile:', withProfile.error.message);
      const base = await supabase
        .from('feedbacks')
        .select(feedbackSelectBase)
        .eq('shop_id', shop_id)
        .order('submitted_at', { ascending: false })
        .limit(80);
      if (base.error) throw base.error;
      feedbackRows = base.data ?? [];
    } else {
      feedbackRows = withProfile.data ?? [];
    }

    const nameByCustomerId = await loadCustomerNameMap(
      (feedbackRows ?? []).map((r: any) => r.customer_id as string).filter(Boolean)
    );

    const latestFeedbacks = (feedbackRows ?? []).map((r: any) => {
      const ar = Array.isArray(r.analysis_results)
        ? r.analysis_results[0]
        : r.analysis_results;
      const { cleanText, categorized } = parseCategorizedFeedback(r.review_text);
      return {
        feedback_id: r.feedback_id,
        customer_name: customerNameFromRow(r, nameByCustomerId),
        emoji_rating: r.emoji_rating,
        review_text: cleanText,
        categorized,
        submitted_at: r.submitted_at,
        sentiment_category: ar?.sentiment_category ?? null,
      };
    });

    const categoryComments = buildCategoryComments(feedbackRows ?? [], nameByCustomerId);
    const categorizedSummary = computeCategorizedStats(feedbackRows ?? []);

    const analyzedFeedbacks = (feedbackRows ?? []).map((r: any) => {
      const ar = Array.isArray(r.analysis_results)
        ? r.analysis_results[0]
        : r.analysis_results;
      return AnalysisService.backfillExperienceThemes({
        feedback_id: r.feedback_id,
        emoji_rating: r.emoji_rating,
        review_text: r.review_text,
        submitted_at: r.submitted_at,
        customer_name: customerNameFromRow(r, nameByCustomerId),
        sentiment_category: ar?.sentiment_category ?? null,
        compliment_themes: { ...(ar?.compliment_themes ?? {}) },
        complaint_themes: { ...(ar?.complaint_themes ?? {}) },
        compliment_categories: ar?.compliment_categories ?? [],
        complaint_categories: ar?.complaint_categories ?? [],
      });
    });

    const complaintReviewCounts: Record<string, number> = {};
    const complimentReviewCounts: Record<string, number> = {};
    for (const row of analyzedFeedbacks) {
      for (const [theme, count] of Object.entries(row.complaint_themes ?? {})) {
        if ((count as number) > 0) {
          complaintReviewCounts[theme] = (complaintReviewCounts[theme] || 0) + 1;
        }
      }
      for (const [theme, count] of Object.entries(row.compliment_themes ?? {})) {
        if ((count as number) > 0) {
          complimentReviewCounts[theme] = (complimentReviewCounts[theme] || 0) + 1;
        }
      }
    }

    // Aggregate sentiment from linked reviews (matches Latest Reviews list)
    const sentimentCounts: Record<string, number> = {
      very_positive: 0, positive: 0, neutral: 0, negative: 0, very_negative: 0
    };
    let analyzedFeedbackCount = 0;
    for (const row of feedbackRows ?? []) {
      const ar = Array.isArray(row.analysis_results)
        ? row.analysis_results[0]
        : row.analysis_results;
      const category = ar?.sentiment_category as string | undefined;
      if (category && Object.prototype.hasOwnProperty.call(sentimentCounts, category)) {
        sentimentCounts[category]++;
        analyzedFeedbackCount++;
      }
    }

    const themeCounts: Record<string, number> = {};
    const complaintThemes: Record<string, number> = {};
    const complimentThemes: Record<string, number> = {};

    results.forEach(r => {
      // Overall Themes
      if (r.detected_themes) {
        Object.entries(r.detected_themes).forEach(([theme, count]) => {
          themeCounts[theme] = (themeCounts[theme] || 0) + (count as number);
        });
      }

      // Complaint Themes (Areas to Improve)
      if (r.complaint_themes) {
        Object.entries(r.complaint_themes).forEach(([theme, count]) => {
          complaintThemes[theme] = (complaintThemes[theme] || 0) + (count as number);
        });
      }

      // Compliment Themes (Strengths)
      if (r.compliment_themes) {
        Object.entries(r.compliment_themes).forEach(([theme, count]) => {
          complimentThemes[theme] = (complimentThemes[theme] || 0) + (count as number);
        });
      }
    });

    // 4. Aggregate Emoji Ratings (The 5 emojis)
    const { data: allFeedbacks } = await supabase
      .from('feedbacks')
      .select('emoji_rating')
      .eq('shop_id', shop_id);

    const emojiSummary: Record<string, number> = {
      'Very Poor': 0, 'Poor': 0, 'Neutral': 0, 'Good': 0, 'Excellent': 0
    };

    (allFeedbacks || []).forEach(f => {
      if (f.emoji_rating && emojiSummary.hasOwnProperty(f.emoji_rating)) {
        emojiSummary[f.emoji_rating]++;
      }
    });

    const totalFeedbacks = (allFeedbacks || []).length;
    let categorizedReviews = 0;
    let unclassifiedReviews = 0;
    for (const row of analyzedFeedbacks) {
      if (AnalysisService.hasThemeHits(row.compliment_themes, row.complaint_themes)) {
        categorizedReviews += 1;
      } else {
        unclassifiedReviews += 1;
      }
    }

    res.json({
      shop_id,
      sentiment_summary: sentimentCounts,
      emoji_summary: emojiSummary,
      theme_summary: themeCounts,
      complaint_themes: complaintThemes,
      compliment_themes: complimentThemes,
      complaint_review_counts: complaintReviewCounts,
      compliment_review_counts: complimentReviewCounts,
      latest_reviews: latestFeedbacks,
      category_comments: categoryComments,
      analyzed_feedbacks: analyzedFeedbacks,
      categorized_summary: categorizedSummary,
      total_analyzed: analyzedFeedbackCount || results.length,
      total_feedbacks: totalFeedbacks,
      coverage: {
        total_reviews: totalFeedbacks,
        categorized_reviews: categorizedReviews,
        unclassified_reviews: unclassifiedReviews,
      },
    });

  } catch (error: any) {
    console.error('Get insights error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch insights' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// CUSTOMER: Get All Reviews for a Shop
// ═══════════════════════════════════════════════════════════════════════════
router.get('/shop/:shop_id', async (req: Request, res: Response) => {
  try {
    const { shop_id } = req.params;
    const { data, error } = await supabase
      .from('feedbacks')
      .select(`
        feedback_id,
        emoji_rating,
        review_text,
        submitted_at,
        customer_profile (
          user_id
        ),
        analysis_results (
          sentiment_category
        )
      `)
      .eq('shop_id', shop_id)
      .order('submitted_at', { ascending: false });

    if (error) throw error;

    // Flatten sentiment_category and parse categorized feedback
    const reviews = (data ?? []).map((r: any) => {
      const { cleanText, categorized } = parseCategorizedFeedback(r.review_text);
      return {
        ...r,
        review_text: cleanText,
        categorized,
        sentiment_category: r.analysis_results?.[0]?.sentiment_category
          ?? r.analysis_results?.sentiment_category
          ?? null,
      };
    });

    res.json({ success: true, reviews });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
