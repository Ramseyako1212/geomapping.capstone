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

    const { service_record_id, shop_id, emoji_rating, review_text } = req.body;

    if (!service_record_id || !shop_id) {
      return res.status(400).json({ error: 'service_record_id and shop_id are required' });
    }

    // 1. Save feedback
    const { data: feedback, error: fbErr } = await supabase
      .from('feedbacks')
      .insert({
        service_record_id,
        customer_id,
        shop_id,
        emoji_rating,
        review_text: review_text?.trim() || '',
      })
      .select()
      .single();

    if (fbErr) {
      if (fbErr.code === '23505') return res.status(409).json({ error: 'Feedback already submitted for this service' });
      throw fbErr;
    }

    // 2. Run analysis if text exists
    if (review_text && review_text.trim().length > 0) {
      const analysis = AnalysisService.analyzeFeedback(review_text);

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
        });

      if (analErr) console.error('Analysis save error:', analErr);
    }

    res.status(201).json({ success: true, feedback });
  } catch (error: any) {
    console.error('Submit feedback error:', error);
    res.status(500).json({ error: error.message || 'Failed to submit feedback' });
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
      .select('sentiment_category, detected_themes, complaint_categories, compliment_categories')
      .eq('shop_id', shop_id);

    if (error) throw error;

    // Aggregate sentiment
    const sentimentCounts: Record<string, number> = {
      very_positive: 0, positive: 0, neutral: 0, negative: 0, very_negative: 0
    };
    const themeCounts: Record<string, number> = {};
    const topComplaints: Record<string, number> = {};
    const topCompliments: Record<string, number> = {};

    results.forEach(r => {
      sentimentCounts[r.sentiment_category]++;
      
      // Themes
      if (r.detected_themes) {
        Object.entries(r.detected_themes).forEach(([theme, count]) => {
          themeCounts[theme] = (themeCounts[theme] || 0) + (count as number);
        });
      }

      // Complaints
      if (r.complaint_categories) {
        r.complaint_categories.forEach((c: string) => {
          topComplaints[c] = (topComplaints[c] || 0) + 1;
        });
      }

      // Compliments
      if (r.compliment_categories) {
        r.compliment_categories.forEach((c: string) => {
          topCompliments[c] = (topCompliments[c] || 0) + 1;
        });
      }
    });

    res.json({
      shop_id,
      sentiment_summary: sentimentCounts,
      theme_summary: themeCounts,
      top_complaints: topComplaints,
      top_compliments: topCompliments,
      total_analyzed: results.length
    });
  } catch (error: any) {
    console.error('Get insights error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch insights' });
  }
});

export default router;
