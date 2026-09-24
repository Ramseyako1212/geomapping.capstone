import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { AuditService } from '../services/audit';
import {
  debitShopPoints,
  getShopLoyaltyRules,
  getShopWallet,
  getShopWalletBalance,
  listCustomerShopWallets,
} from '../utils/shop-rewards';

const router = Router();

// ── Helper: get customer_id from user_id (Auto-Repair) ─────────────────────
async function getCustomerId(user_id: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('customer_profile')
    .select('customer_id')
    .eq('user_id', user_id)
    .maybeSingle();

  if (data?.customer_id) return data.customer_id;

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

// GET /api/rewards/my
// Optional ?shop_id= — when set, returns that shop wallet + shop loyalty rules.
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

      const shopIdFilter = typeof req.query.shop_id === 'string' ? req.query.shop_id : null;

      // Parallel reads — sequential awaits made Benefits feel sluggish.
      const rewardsPromise = supabase
        .from('rewards')
        .select(
          'reward_id, customer_id, total_points_earned, total_points_redeemed, current_balance, last_updated',
        )
        .eq('customer_id', customer_id)
        .maybeSingle();

      const walletsPromise = listCustomerShopWallets(customer_id);

      const txPromise = supabase
        .from('point_transactions')
        .select(`
          transaction_id,
          transaction_type,
          point_amount,
          transaction_date,
          notes,
          shop_id,
          shop_profiles ( shop_id, shop_name )
        `)
        .eq('customer_id', customer_id)
        .order('transaction_date', { ascending: false })
        .limit(30);

      const countPromise = supabase
        .from('point_transactions')
        .select('transaction_id', { count: 'exact', head: true })
        .eq('customer_id', customer_id)
        .eq('transaction_type', 'earned');

      const shopExtrasPromise = shopIdFilter
        ? Promise.all([
            getShopWallet(customer_id, shopIdFilter),
            getShopLoyaltyRules(shopIdFilter),
          ])
        : Promise.resolve([null, null] as const);

      const [
        { data: rewardsRow, error: rewardsErr },
        shop_wallets,
        { data: transactions, error: txErr },
        { count: totalServices, error: countErr },
        [shop_wallet, shop_rules],
      ] = await Promise.all([
        rewardsPromise,
        walletsPromise,
        txPromise,
        countPromise,
        shopExtrasPromise,
      ]);

      if (rewardsErr) throw rewardsErr;
      if (txErr) throw txErr;
      if (countErr) throw countErr;

      let rewards = rewardsRow;
      if (!rewards) {
        const { data: created, error: createErr } = await supabase
          .from('rewards')
          .insert({
            customer_id,
            total_points_earned: 0,
            total_points_redeemed: 0,
            current_balance: 0,
          })
          .select(
            'reward_id, customer_id, total_points_earned, total_points_redeemed, current_balance, last_updated',
          )
          .single();
        if (createErr) throw createErr;
        rewards = created;
      }

      const filteredTx = shopIdFilter
        ? (transactions ?? []).filter((t) => t.shop_id === shopIdFilter)
        : (transactions ?? []);

      res.json({
        rewards,
        shop_wallets,
        shop_wallet,
        shop_rules,
        transactions: filteredTx,
        total_services: totalServices ?? 0,
        note: 'Points are per shop. Redeem only at the shop where they were earned.',
      });
    } catch (error: any) {
      console.error('Get my rewards error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch rewards' });
    }
  }
);

// POST /api/rewards/redeem — redeem from THIS shop's wallet only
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

      const rules = await getShopLoyaltyRules(shop_id);
      if (!rules) return res.status(404).json({ error: 'Shop not found' });
      if (!rules.accepts_point_redemption) {
        return res.status(403).json({ error: 'This shop does not accept point redemptions' });
      }
      if (pointsAmount < rules.min_points_for_redemption) {
        return res.status(400).json({
          error: `Minimum redemption at this shop is ${rules.min_points_for_redemption} points`,
        });
      }
      if (pointsAmount > rules.max_redeem_points) {
        return res.status(400).json({
          error: `Maximum redemption at this shop is ${rules.max_redeem_points} points`,
        });
      }

      const balance = await getShopWalletBalance(customer_id, shop_id);
      if (balance < pointsAmount) {
        return res.status(400).json({
          error: `Insufficient points at this shop. You have ${balance} pts here but tried to redeem ${pointsAmount} pts.`,
        });
      }

      const ok = await debitShopPoints({
        customer_id,
        shop_id,
        amount: pointsAmount,
        notes: `Redeemed at ${rules.shop_name}`,
      });
      if (!ok) {
        return res.status(400).json({ error: 'Balance changed or insufficient points. Please try again.' });
      }

      void AuditService.logActivity(req.user!.user_id, 'customer', 'POINTS_REDEEMED', {
        targetId: shop_id,
        targetType: 'shop_profiles',
        details: { shop_id, shop_name: rules.shop_name, points: pointsAmount, new_balance: balance - pointsAmount },
      });

      res.json({
        success: true,
        message: `Successfully redeemed ${pointsAmount} points at ${rules.shop_name}`,
        new_balance: balance - pointsAmount,
        shop_id,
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

      const { data: todayTx, error: todayErr } = await supabase
        .from('point_transactions')
        .select('point_amount, transaction_type')
        .eq('shop_id', shop_id)
        .gte('transaction_date', today.toISOString());

      if (todayErr) throw todayErr;

      const pointsGrantedToday = (todayTx ?? [])
        .filter((t) => t.transaction_type === 'earned')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

      const pointsRedeemedToday = (todayTx ?? [])
        .filter((t) => t.transaction_type === 'redeemed')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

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

      const { data: allTx } = await supabase
        .from('point_transactions')
        .select('point_amount, transaction_type')
        .eq('shop_id', shop_id);

      const totalGranted = (allTx ?? [])
        .filter((t) => t.transaction_type === 'earned')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

      const totalRedeemed = (allTx ?? [])
        .filter((t) => t.transaction_type === 'redeemed')
        .reduce((sum, t) => sum + (t.point_amount ?? 0), 0);

      const rules = await getShopLoyaltyRules(shop_id);

      res.json({
        shop_id,
        rules,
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

// Owner views a customer's balance AT THEIR SHOP only
router.get(
  '/customer/:customer_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const { customer_id } = req.params;
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const wallet = await getShopWallet(String(customer_id), shop_id);

      res.json({
        rewards: wallet ?? { current_balance: 0, total_points_earned: 0, total_points_redeemed: 0 },
        shop_id,
        scope: 'shop',
      });
    } catch (error: any) {
      console.error('Get customer rewards error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch customer rewards' });
    }
  }
);

type LoyaltyVisitAgg = {
  visit_count: number;
  last_visit_at: string | null;
  first_visit_at: string | null;
  last_points_earned_at: string | null;
  points_earned_at_shop: number;
  points_redeemed_at_shop: number;
};

async function buildShopLoyaltyCustomers(shop_id: string) {
  const agg = new Map<string, LoyaltyVisitAgg>();

  const touch = (customerId: string) => {
    if (!agg.has(customerId)) {
      agg.set(customerId, {
        visit_count: 0,
        last_visit_at: null,
        first_visit_at: null,
        last_points_earned_at: null,
        points_earned_at_shop: 0,
        points_redeemed_at_shop: 0,
      });
    }
    return agg.get(customerId)!;
  };

  const { data: serviceRows } = await supabase
    .from('service_records')
    .select('customer_id, service_end_time')
    .eq('shop_id', shop_id)
    .eq('final_status', 'completed')
    .not('customer_id', 'is', null);

  for (const row of serviceRows ?? []) {
    const cid = row.customer_id as string;
    const at = row.service_end_time as string;
    const slot = touch(cid);
    slot.visit_count += 1;
    if (!slot.last_visit_at || at > slot.last_visit_at) slot.last_visit_at = at;
    if (!slot.first_visit_at || at < slot.first_visit_at) slot.first_visit_at = at;
  }

  const { data: pointRows } = await supabase
    .from('point_transactions')
    .select('customer_id, point_amount, transaction_type, transaction_date')
    .eq('shop_id', shop_id);

  for (const row of pointRows ?? []) {
    const cid = row.customer_id as string;
    const slot = touch(cid);
    const amt = Number(row.point_amount) || 0;
    const at = row.transaction_date as string;
    if (row.transaction_type === 'earned') {
      slot.points_earned_at_shop += amt;
      if (at && (!slot.last_points_earned_at || at > slot.last_points_earned_at)) {
        slot.last_points_earned_at = at;
      }
    }
    if (row.transaction_type === 'redeemed') slot.points_redeemed_at_shop += amt;
  }

  const customerIds = Array.from(agg.keys());
  if (customerIds.length === 0) {
    return [];
  }

  const { data: profiles } = await supabase
    .from('customer_profile')
    .select('customer_id, full_name')
    .in('customer_id', customerIds);

  // Per-shop wallets (not global)
  const { data: walletRows } = await supabase
    .from('customer_shop_rewards')
    .select('customer_id, current_balance, total_points_earned, total_points_redeemed, last_updated')
    .eq('shop_id', shop_id)
    .in('customer_id', customerIds);

  const profileById = new Map((profiles ?? []).map((p) => [p.customer_id, p]));
  const walletById = new Map((walletRows ?? []).map((r) => [r.customer_id, r]));

  const customers = customerIds.map((customer_id) => {
    const stats = agg.get(customer_id)!;
    const profile = profileById.get(customer_id);
    const wallet = walletById.get(customer_id);
    return {
      customer_id,
      current_balance: wallet?.current_balance ?? stats.points_earned_at_shop - stats.points_redeemed_at_shop,
      total_points_earned: wallet?.total_points_earned ?? stats.points_earned_at_shop,
      total_points_redeemed: wallet?.total_points_redeemed ?? stats.points_redeemed_at_shop,
      rewards_last_updated: wallet?.last_updated ?? null,
      visit_count: stats.visit_count,
      last_visit_at: stats.last_visit_at,
      first_visit_at: stats.first_visit_at,
      last_points_earned_at: stats.last_points_earned_at,
      points_earned_at_shop: stats.points_earned_at_shop,
      points_redeemed_at_shop: stats.points_redeemed_at_shop,
      customer_profile: profile
        ? { customer_id: profile.customer_id, full_name: profile.full_name }
        : { customer_id, full_name: 'Unknown Customer' },
    };
  });

  customers.sort((a, b) => {
    const ta = a.last_points_earned_at
      ? new Date(a.last_points_earned_at).getTime()
      : a.last_visit_at
        ? new Date(a.last_visit_at).getTime()
        : 0;
    const tb = b.last_points_earned_at
      ? new Date(b.last_points_earned_at).getTime()
      : b.last_visit_at
        ? new Date(b.last_visit_at).getTime()
        : 0;
    return tb - ta;
  });

  return customers;
}

router.get(
  '/customers',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const shop_id = await getOwnerShopId(req.user!.user_id);
      if (!shop_id) return res.status(404).json({ error: 'No approved shop found' });

      const customers = await buildShopLoyaltyCustomers(shop_id);

      res.json({ shop_id, customers });
    } catch (error: any) {
      console.error('List loyalty customers error:', error);
      res.status(500).json({ error: error.message || 'Failed to list customers' });
    }
  }
);

export default router;
