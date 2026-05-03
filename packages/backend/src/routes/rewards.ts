import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';

const router = Router();

// ── Helper: get customer_id from user_id (Auto-Repair) ─────────────────────
async function getCustomerId(user_id: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('customer_profile')
    .select('customer_id')
    .eq('user_id', user_id)
    .maybeSingle();

  if (data?.customer_id) return data.customer_id;

  // Auto-Repair: Create missing profile
  const { data: user } = await supabase.from('users').select('email').eq('user_id', user_id).single();
  const email = user?.email || 'user';
  
  const { data: newProfile, error: insertError } = await supabase
    .from('customer_profile')
    .insert([{ user_id, full_name: email.split('@')[0] }])
    .select('customer_id')
    .single();

  if (insertError) {
    console.error('Auto-repair customer_profile failed:', insertError);
    return null;
  }
  
  return newProfile?.customer_id ?? null;
}

// ── Helper: get owner's shop_id ───────────────────────────────────────────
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
//  CUSTOMER ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/rewards/my
// Returns the customer's reward balance and full transaction history.
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/my',
  authMiddleware,
  roleMiddleware(['customer']),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      // Get or create rewards row
      let { data: rewards } = await supabase
        .from('rewards')
        .select('*')
        .eq('customer_id', customer_id)
        .maybeSingle();

      if (!rewards) {
        // First time — create a zero-balance record
        const { data: created, error: createErr } = await supabase
          .from('rewards')
          .insert({
            customer_id,
            total_points_earned: 0,
            total_points_redeemed: 0,
            current_balance: 0,
          })
          .select()
          .single();
        if (createErr) throw createErr;
        rewards = created;
      }

      // Get transaction history
      const { data: transactions, error: txErr } = await supabase
        .from('point_transactions')
        .select(`
          transaction_id,
          transaction_type,
          point_amount,
          transaction_date,
          notes,
          shop_profiles ( shop_id, shop_name )
        `)
        .eq('customer_id', customer_id)
        .order('transaction_date', { ascending: false })
        .limit(50);

      if (txErr) throw txErr;

      // Count completed services (washes)
      const { count: totalServices } = await supabase
        .from('point_transactions')
        .select('transaction_id', { count: 'exact', head: true })
        .eq('customer_id', customer_id)
        .eq('transaction_type', 'earned');

      res.json({
        rewards,
        transactions: transactions ?? [],
        total_services: totalServices ?? 0,
      });
    } catch (error: any) {
      console.error('Get my rewards error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch rewards' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// POST /api/rewards/redeem
// Customer redeems points at a specific shop.
// Body: { shop_id, points_to_redeem }
// ───────────────────────────────────────────────────────────────────────────
router.post(
  '/redeem',
  authMiddleware,
  roleMiddleware(['customer']),
  async (req: Request, res: Response) => {
    try {
      const customer_id = await getCustomerId(req.user!.user_id);
      if (!customer_id) {
        return res.status(404).json({ error: 'Customer profile not found' });
      }

      const { shop_id, points_to_redeem } = req.body;

      if (!shop_id || !points_to_redeem) {
        return res.status(400).json({ error: 'shop_id and points_to_redeem are required' });
      }

      const pointsAmount = Number(points_to_redeem);
      if (isNaN(pointsAmount) || pointsAmount <= 0) {
        return res.status(400).json({ error: 'points_to_redeem must be a positive number' });
      }

      // Check the shop accepts redemption and get minimum threshold
      const { data: shop } = await supabase
        .from('shop_profiles')
        .select('shop_id, shop_name, accepts_point_redemption, min_points_for_redemption')
        .eq('shop_id', shop_id)
        .maybeSingle();

      if (!shop) return res.status(404).json({ error: 'Shop not found' });
      if (!shop.accepts_point_redemption) {
        return res.status(403).json({ error: 'This shop does not accept point redemptions' });
      }
      if (pointsAmount < (shop.min_points_for_redemption ?? 0)) {
        return res.status(400).json({
          error: `Minimum redemption at this shop is ${shop.min_points_for_redemption} points`,
        });
      }

      // Check customer's current balance
      const { data: rewards } = await supabase
        .from('rewards')
        .select('reward_id, current_balance, total_points_redeemed')
        .eq('customer_id', customer_id)
        .maybeSingle();

      if (!rewards) {
        return res.status(400).json({ error: 'No rewards account found. Earn points first.' });
      }

      if (rewards.current_balance < pointsAmount) {
        return res.status(400).json({
          error: `Insufficient points. You have ${rewards.current_balance} pts but tried to redeem ${pointsAmount} pts.`,
        });
      }

      // Deduct points from balance
      const newBalance = rewards.current_balance - pointsAmount;
      const newRedeemed = (rewards.total_points_redeemed ?? 0) + pointsAmount;

      const { error: updateErr, count } = await supabase
        .from('rewards')
        .update({
          current_balance: newBalance,
          total_points_redeemed: newRedeemed,
          last_updated: new Date().toISOString(),
        })
        .eq('reward_id', rewards.reward_id)
        .gte('current_balance', pointsAmount); // Safety: double-check balance at the moment of update

      if (updateErr) throw updateErr;
      if (count === 0) {
        return res.status(400).json({ error: 'Balance changed or insufficient points. Please try again.' });
      }

      // Record the redemption transaction
      const { data: transaction, error: txErr } = await supabase
        .from('point_transactions')
        .insert({
          reward_id: rewards.reward_id,
          customer_id,
          shop_id,
          transaction_type: 'redeemed',
          point_amount: pointsAmount,
          notes: `Redeemed at ${shop.shop_name}`,
        })
        .select()
        .single();

      if (txErr) throw txErr;

      res.json({
        success: true,
        message: `Successfully redeemed ${pointsAmount} points at ${shop.shop_name}`,
        new_balance: newBalance,
        transaction,
      });
    } catch (error: any) {
      console.error('Redeem points error:', error);
      res.status(500).json({ error: error.message || 'Failed to redeem points' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
//  OWNER ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/rewards/shop
// Owner views points activity at their shop (points granted today + totals).
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/shop',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Points earned at this shop today
      const { data: todayTx, error: todayErr } = await supabase
        .from('point_transactions')
        .select('point_amount, transaction_type')
        .eq('shop_id', shop_id)
        .gte('transaction_date', today.toISOString());

      if (todayErr) throw todayErr;

      const pointsGrantedToday = (todayTx ?? [])
        .filter(t => t.transaction_type === 'earned')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

      const pointsRedeemedToday = (todayTx ?? [])
        .filter(t => t.transaction_type === 'redeemed')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

      // Recent transactions at this shop
      const { data: recentTx, error: recentErr } = await supabase
        .from('point_transactions')
        .select(`
          transaction_id,
          transaction_type,
          point_amount,
          transaction_date,
          notes,
          customer_profile ( customer_id, full_name )
        `)
        .eq('shop_id', shop_id)
        .order('transaction_date', { ascending: false })
        .limit(20);

      if (recentErr) throw recentErr;

      // All-time totals for this shop
      const { data: allTx } = await supabase
        .from('point_transactions')
        .select('point_amount, transaction_type')
        .eq('shop_id', shop_id);

      const totalGranted = (allTx ?? [])
        .filter(t => t.transaction_type === 'earned')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

      const totalRedeemed = (allTx ?? [])
        .filter(t => t.transaction_type === 'redeemed')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

      res.json({
        shop_id,
        today: {
          points_granted: pointsGrantedToday,
          points_redeemed: pointsRedeemedToday,
        },
        all_time: {
          total_granted: totalGranted,
          total_redeemed: totalRedeemed,
        },
        recent_transactions: recentTx ?? [],
      });
    } catch (error: any) {
      console.error('Get shop rewards error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch shop rewards' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// GET /api/rewards/customer/:customer_id
// Owner views a specific customer's reward balance.
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/customer/:customer_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const { customer_id } = req.params;

      const { data: rewards, error } = await supabase
        .from('rewards')
        .select('*')
        .eq('customer_id', customer_id)
        .maybeSingle();

      if (error) throw error;

      res.json({ rewards: rewards ?? { current_balance: 0, total_points_earned: 0 } });
    } catch (error: any) {
      console.error('Get customer rewards error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch customer rewards' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// GET /api/rewards/customers
// Owner views all customers and their current stamp/point balances.
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/customers',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const { data, error } = await supabase
        .from('rewards')
        .select(`
          current_balance,
          total_points_earned,
          customer_profile (
            customer_id,
            full_name
          )
        `)
        .order('current_balance', { ascending: false });

      if (error) throw error;

      res.json({ customers: data || [] });
    } catch (error: any) {
      console.error('List loyalty customers error:', error);
      res.status(500).json({ error: error.message || 'Failed to list customers' });
    }
  }
);

export default router;
