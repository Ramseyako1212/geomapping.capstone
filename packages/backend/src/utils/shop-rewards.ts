import supabase from '../config/supabase';

export function capRedeemAmount(
  lockedRedeem: number,
  balance: number,
  maxRedeem = 100
): number {
  const locked = Math.max(0, Math.min(maxRedeem, Math.floor(Number(lockedRedeem) || 0)));
  return Math.min(balance, locked, maxRedeem);
}

export interface ShopLoyaltyRules {
  grants_reward_points: boolean;
  accepts_point_redemption: boolean;
  min_points_for_redemption: number;
  /** Points required for 1% discount when reward_type is percent. */
  points_per_percent: number;
  /** Max percent discount (default 10). */
  max_discount_percent: number;
  max_redeem_points: number;
  reward_type: 'points' | 'percent';
  shop_name?: string;
}

export async function getShopLoyaltyRules(shop_id: string): Promise<ShopLoyaltyRules | null> {
  const { data: shop } = await supabase
    .from('shop_profiles')
    .select(
      'shop_name, grants_reward_points, accepts_point_redemption, min_points_for_redemption, reward_type, reward_value'
    )
    .eq('shop_id', shop_id)
    .maybeSingle();

  if (!shop) return null;

  const pointsPerPercent = Math.max(1, Number(shop.reward_value) || 10);
  const maxDiscountPercent = 10;
  return {
    grants_reward_points: shop.grants_reward_points !== false,
    accepts_point_redemption: shop.accepts_point_redemption !== false,
    min_points_for_redemption: Math.max(0, Number(shop.min_points_for_redemption) || 0),
    points_per_percent: pointsPerPercent,
    max_discount_percent: maxDiscountPercent,
    max_redeem_points: pointsPerPercent * maxDiscountPercent,
    reward_type: (shop.reward_type === 'points' ? 'points' : 'percent') as 'points' | 'percent',
    shop_name: shop.shop_name,
  };
}

/** Discount amount from redeem points using shop rules (percent mode). */
export function computeRedeemDiscount(
  originalPrice: number,
  pointsRedeemed: number,
  rules: ShopLoyaltyRules
): number {
  if (pointsRedeemed <= 0 || originalPrice <= 0) return 0;
  const percent = pointsRedeemed / rules.points_per_percent;
  const capped = Math.min(percent, rules.max_discount_percent);
  return originalPrice * (capped / 100);
}

async function ensureShopWallet(customer_id: string, shop_id: string): Promise<string> {
  const { data: existing } = await supabase
    .from('customer_shop_rewards')
    .select('shop_reward_id')
    .eq('customer_id', customer_id)
    .eq('shop_id', shop_id)
    .maybeSingle();

  if (existing?.shop_reward_id) return existing.shop_reward_id;

  const { data: created, error } = await supabase
    .from('customer_shop_rewards')
    .insert({
      customer_id,
      shop_id,
      current_balance: 0,
      total_points_earned: 0,
      total_points_redeemed: 0,
    })
    .select('shop_reward_id')
    .single();

  if (error) {
    // Race: another request may have created it
    const { data: again } = await supabase
      .from('customer_shop_rewards')
      .select('shop_reward_id')
      .eq('customer_id', customer_id)
      .eq('shop_id', shop_id)
      .maybeSingle();
    if (again?.shop_reward_id) return again.shop_reward_id;
    throw error;
  }
  return created.shop_reward_id;
}

async function ensureGlobalAggregate(customer_id: string): Promise<string> {
  const { data: existing } = await supabase
    .from('rewards')
    .select('reward_id')
    .eq('customer_id', customer_id)
    .maybeSingle();

  if (existing?.reward_id) return existing.reward_id;

  const { data: created, error } = await supabase
    .from('rewards')
    .insert({
      customer_id,
      total_points_earned: 0,
      total_points_redeemed: 0,
      current_balance: 0,
    })
    .select('reward_id')
    .single();

  if (error) throw error;
  return created.reward_id;
}

/** Keep global rewards row as sum of shop wallets (display aggregate only). */
async function syncGlobalAggregate(customer_id: string): Promise<void> {
  const reward_id = await ensureGlobalAggregate(customer_id);

  const { data: wallets } = await supabase
    .from('customer_shop_rewards')
    .select('current_balance, total_points_earned, total_points_redeemed')
    .eq('customer_id', customer_id);

  const sumBalance = (wallets ?? []).reduce((s, w) => s + (Number(w.current_balance) || 0), 0);
  const sumEarned = (wallets ?? []).reduce((s, w) => s + (Number(w.total_points_earned) || 0), 0);
  const sumRedeemed = (wallets ?? []).reduce((s, w) => s + (Number(w.total_points_redeemed) || 0), 0);

  await supabase
    .from('rewards')
    .update({
      current_balance: sumBalance,
      total_points_earned: sumEarned,
      total_points_redeemed: sumRedeemed,
      last_updated: new Date().toISOString(),
    })
    .eq('reward_id', reward_id);
}

export async function getShopWalletBalance(
  customer_id: string,
  shop_id: string
): Promise<number> {
  const { data } = await supabase
    .from('customer_shop_rewards')
    .select('current_balance')
    .eq('customer_id', customer_id)
    .eq('shop_id', shop_id)
    .maybeSingle();

  return Number(data?.current_balance) || 0;
}

export async function getShopWallet(
  customer_id: string,
  shop_id: string
): Promise<{
  current_balance: number;
  total_points_earned: number;
  total_points_redeemed: number;
  shop_reward_id?: string;
} | null> {
  const { data } = await supabase
    .from('customer_shop_rewards')
    .select('*')
    .eq('customer_id', customer_id)
    .eq('shop_id', shop_id)
    .maybeSingle();

  if (!data) {
    return {
      current_balance: 0,
      total_points_earned: 0,
      total_points_redeemed: 0,
    };
  }
  return data;
}

/** Credit/debit the per-shop wallet after a completed service. */
export async function applyShopServiceRewards(params: {
  customer_id: string;
  shop_id: string;
  pointsToGrant: number;
  pointsRedeemed: number;
  service_record_id?: string | null;
}): Promise<void> {
  const pointsGranted = Math.max(0, Math.floor(params.pointsToGrant));
  const pointsRedeemed = Math.max(0, Math.floor(params.pointsRedeemed));
  if (pointsGranted <= 0 && pointsRedeemed <= 0) return;

  await ensureShopWallet(params.customer_id, params.shop_id);
  const reward_id = await ensureGlobalAggregate(params.customer_id);

  const { data: existing } = await supabase
    .from('customer_shop_rewards')
    .select('shop_reward_id, current_balance, total_points_earned, total_points_redeemed')
    .eq('customer_id', params.customer_id)
    .eq('shop_id', params.shop_id)
    .maybeSingle();

  if (!existing) throw new Error('Failed to open shop wallet');

  const nextBalance = Math.max(
    0,
    (existing.current_balance ?? 0) - pointsRedeemed + pointsGranted
  );

  await supabase
    .from('customer_shop_rewards')
    .update({
      current_balance: nextBalance,
      total_points_earned: (existing.total_points_earned ?? 0) + pointsGranted,
      total_points_redeemed: (existing.total_points_redeemed ?? 0) + pointsRedeemed,
      last_updated: new Date().toISOString(),
    })
    .eq('shop_reward_id', existing.shop_reward_id);

  if (pointsGranted > 0) {
    await supabase.from('point_transactions').insert({
      reward_id,
      customer_id: params.customer_id,
      shop_id: params.shop_id,
      service_record_id: params.service_record_id ?? null,
      transaction_type: 'earned',
      point_amount: pointsGranted,
      notes: 'Points earned for completed service (shop wallet)',
    });
  }

  if (pointsRedeemed > 0) {
    await supabase.from('point_transactions').insert({
      reward_id,
      customer_id: params.customer_id,
      shop_id: params.shop_id,
      service_record_id: params.service_record_id ?? null,
      transaction_type: 'redeemed',
      point_amount: pointsRedeemed,
      notes: 'Points redeemed as discount (shop wallet)',
    });
  }

  await syncGlobalAggregate(params.customer_id);
}

export async function debitShopPoints(params: {
  customer_id: string;
  shop_id: string;
  amount: number;
  notes?: string;
}): Promise<boolean> {
  const amount = Math.max(0, Math.floor(params.amount));
  if (amount <= 0) return true;

  await ensureShopWallet(params.customer_id, params.shop_id);
  const reward_id = await ensureGlobalAggregate(params.customer_id);

  const { data: wallet } = await supabase
    .from('customer_shop_rewards')
    .select('shop_reward_id, current_balance, total_points_redeemed')
    .eq('customer_id', params.customer_id)
    .eq('shop_id', params.shop_id)
    .maybeSingle();

  if (!wallet || (wallet.current_balance ?? 0) < amount) return false;

  const { data: updated, error } = await supabase
    .from('customer_shop_rewards')
    .update({
      current_balance: wallet.current_balance - amount,
      total_points_redeemed: (wallet.total_points_redeemed ?? 0) + amount,
      last_updated: new Date().toISOString(),
    })
    .eq('shop_reward_id', wallet.shop_reward_id)
    .gte('current_balance', amount)
    .select('shop_reward_id')
    .maybeSingle();

  if (error) throw error;
  if (!updated) return false;

  await supabase.from('point_transactions').insert({
    reward_id,
    customer_id: params.customer_id,
    shop_id: params.shop_id,
    transaction_type: 'redeemed',
    point_amount: amount,
    notes: params.notes ?? 'Points redeemed',
  });

  await syncGlobalAggregate(params.customer_id);
  return true;
}

export async function refundShopPoints(params: {
  customer_id: string;
  shop_id: string;
  amount: number;
  notes?: string;
}): Promise<void> {
  const amount = Math.max(0, Math.floor(params.amount));
  if (amount <= 0) return;

  await ensureShopWallet(params.customer_id, params.shop_id);
  const reward_id = await ensureGlobalAggregate(params.customer_id);

  const { data: wallet } = await supabase
    .from('customer_shop_rewards')
    .select('shop_reward_id, current_balance, total_points_redeemed')
    .eq('customer_id', params.customer_id)
    .eq('shop_id', params.shop_id)
    .maybeSingle();

  if (!wallet) return;

  await supabase
    .from('customer_shop_rewards')
    .update({
      current_balance: (wallet.current_balance ?? 0) + amount,
      total_points_redeemed: Math.max(0, (wallet.total_points_redeemed ?? 0) - amount),
      last_updated: new Date().toISOString(),
    })
    .eq('shop_reward_id', wallet.shop_reward_id);

  await supabase.from('point_transactions').insert({
    reward_id,
    customer_id: params.customer_id,
    shop_id: params.shop_id,
    transaction_type: 'adjusted',
    point_amount: amount,
    notes: params.notes ?? 'Points refunded',
  });

  await syncGlobalAggregate(params.customer_id);
}

/** List all shop wallets for a customer (for loyalty UI). */
export async function listCustomerShopWallets(customer_id: string) {
  const { data, error } = await supabase
    .from('customer_shop_rewards')
    .select(`
      shop_reward_id,
      shop_id,
      current_balance,
      total_points_earned,
      total_points_redeemed,
      last_updated,
      shop_profiles ( shop_id, shop_name, shop_address )
    `)
    .eq('customer_id', customer_id)
    .order('last_updated', { ascending: false });

  if (error) throw error;
  return data ?? [];
}
