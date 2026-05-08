import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { AnalysisService } from '../services/analysis';

const router = Router();

// ── Helper: get customer_id from user_id ──────────────────────────────────
async function getCustomerId(user_id: string): Promise<string | null> {
  const { data } = await supabase
    .from('customer_profile')
    .select('customer_id')
    .eq('user_id', user_id)
    .maybeSingle();
  return data?.customer_id ?? null;
}

// ── Helper: get owner's shop_id from user_id ──────────────────────────────
async function getOwnerShopId(user_id: string): Promise<string | null> {
  const { data: ownerProfile } = await supabase
    .from('owner_profile')
    .select('owner_id')
    .eq('user_id', user_id)
    .maybeSingle();
  if (!ownerProfile) return null;

  const { data: business } = await supabase
    .from('approved_business_records')
    .select('business_id')
    .eq('owner_id', ownerProfile.owner_id)
    .order('approval_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!business) return null;

  const { data: shop } = await supabase
    .from('shop_profiles')
    .select('shop_id')
    .eq('business_id', business.business_id)
    .maybeSingle();
  return shop?.shop_id ?? null;
}

// ═══════════════════════════════════════════════════════════════════════════
// CUSTOMER: Submit Feedback
// ═══════════════════════════════════════════════════════════════════════════
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const customer_id = await getCustomerId(req.user!.user_id);
    if (!customer_id) return res.status(404).json({ error: 'Customer profile not found' });

    let { service_record_id, shop_id, emoji_rating, review_text } = req.body;

    if (!service_record_id || !shop_id) {
      return res.status(400).json({ error: 'service_record_id and shop_id are required' });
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
        service_record_id = `pending_${service_record_id}`;
      }
    }

    // ── Placeholder ID Recovery ──
    // If we receive a placeholder ID (e.g., 'pending_123'), we find the REAL service_record
    if (service_record_id.startsWith('pending_')) {
      const apptId = service_record_id.replace('pending_', '');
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

      // 2. Secondary Fallback: Search by shop/customer/time if ID still pending
      if (service_record_id.startsWith('pending_')) {
        const { data: lastRec } = await supabase
          .from('service_records')
          .select('service_record_id')
          .eq('customer_id', customer_id)
          .eq('shop_id', shop_id)
          .order('service_end_time', { ascending: false })
          .limit(1)
          .maybeSingle();
        
        if (lastRec) {
          service_record_id = lastRec.service_record_id;
          console.log(`[Feedback Recovery] Found fallback ID: ${service_record_id}`);
        }
      }
    } // FIXED: Added missing closing bracket for `if (service_record_id.startsWith('pending_'))`

    // At this point, if the ID is still pending, no real service record exists yet.
    // Since service_record_id is now nullable in the DB, we save without it.
    const finalServiceRecordId: string | null = service_record_id.startsWith('pending_')
      ? null
      : service_record_id;

    console.log(`[Feedback] Saving with service_record_id: ${finalServiceRecordId ?? 'null (unlinked)'}`);

    // 1. Save feedback
    let feedbackData: any;
    let fbErr: any;

    if (finalServiceRecordId) {
      // Upsert by service_record_id to prevent duplicate reviews for the same service
      const result = await supabase
        .from('feedbacks')
        .upsert({
          service_record_id: finalServiceRecordId,
          customer_id,
          shop_id,
          emoji_rating,
          review_text: review_text?.trim() || '',
        }, { onConflict: 'service_record_id' })
        .select()
        .single();
      feedbackData = result.data;
      fbErr = result.error;
    } else {
      // No service record yet — insert directly (service_record_id is nullable)
      const result = await supabase
        .from('feedbacks')
        .insert({
          customer_id,
          shop_id,
          emoji_rating,
          review_text: review_text?.trim() || '',
        })
        .select()
        .single();
      feedbackData = result.data;
      fbErr = result.error;
    }

    const feedback = feedbackData;

    if (fbErr) {
      if (fbErr.code === '23505') return res.status(409).json({ error: 'Feedback already submitted for this service' });
      throw fbErr;
    }

    // 2. Run analysis if text exists
    let analysis: any = null;
    if (review_text && review_text.trim().length > 0) {
      try {
        analysis = AnalysisService.analyzeFeedback(review_text);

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
      } catch (e) {
        console.error('Analysis runtime error:', e);
      }
    }

    return res.status(201).json({ 
      status: 'success', 
      data: { ...feedback, analysis } 
    });
  } catch (error: any) {
    console.error('Submit feedback error:', error);
    return res.status(500).json({ error: error.message || 'Failed to submit feedback' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// OWNER: Get Feedback Insights
// ═══════════════════════════════════════════════════════════════════════════
router.get('/insights', authMiddleware, roleMiddleware(['owner']), async (req: Request, res: Response) => {
  try {
    const shop_id = await getOwnerShopId(req.user!.user_id);
    if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

    // Fetch analysis results
    const { data: results, error } = await supabase
      .from('analysis_results')
      .select('sentiment_category, detected_themes, complaint_themes, compliment_themes')
      .eq('shop_id', shop_id);

    if (error) throw error;

    // 2. Fetch Latest Raw Feedbacks
    const { data: latestFeedbacks } = await supabase
      .from('feedbacks')
      .select('feedback_id, emoji_rating, review_text, submitted_at')
      .eq('shop_id', shop_id)
      .order('submitted_at', { ascending: false })
      .limit(20);

    // Aggregate sentiment and themes
    const sentimentCounts: Record<string, number> = {
      very_positive: 0, positive: 0, neutral: 0, negative: 0, very_negative: 0
    };
    const themeCounts: Record<string, number> = {};
    const complaintThemes: Record<string, number> = {};
    const complimentThemes: Record<string, number> = {};

    results.forEach(r => {
      if (r.sentiment_category && sentimentCounts.hasOwnProperty(r.sentiment_category)) {
        sentimentCounts[r.sentiment_category]++;
      }
      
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

    res.json({
      shop_id,
      sentiment_summary: sentimentCounts,
      emoji_summary: emojiSummary,
      theme_summary: themeCounts,
      complaint_themes: complaintThemes,
      compliment_themes: complimentThemes,
      latest_reviews: latestFeedbacks || [],
      total_analyzed: results.length,
      total_feedbacks: (allFeedbacks || []).length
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

    // Flatten sentiment_category onto each review for easy client consumption
    const reviews = (data ?? []).map((r: any) => ({
      ...r,
      sentiment_category: r.analysis_results?.[0]?.sentiment_category
        ?? r.analysis_results?.sentiment_category
        ?? null,
    }));

    res.json({ success: true, reviews });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
