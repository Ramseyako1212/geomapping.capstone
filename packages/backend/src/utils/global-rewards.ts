import supabase from '../config/supabase';

export function capRedeemAmount(lockedRedeem: number, balance: number): number {
  const locked = Math.max(0, Math.min(100, Math.floor(Number(lockedRedeem) || 0)));
  return Math.min(balance, locked, 100);
}

async function ensureReward(customer_id: string): Promise<string> {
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

/** Credit/debit the global customer wallet after a completed service. */
export async function applyGlobalServiceRewards(params: {
  customer_id: string;
  shop_id: string;
  pointsToGrant: number;
  pointsRedeemed: number;
  service_record_id?: string | null;
}): Promise<void> {
  const pointsGranted = Math.max(0, Math.floor(params.pointsToGrant));
  const pointsRedeemed = Math.max(0, Math.floor(params.pointsRedeemed));
  if (pointsGranted <= 0 && pointsRedeemed <= 0) return;

  const reward_id = await ensureReward(params.customer_id);

  const { data: existing } = await supabase
    .from('rewards')
    .select('reward_id, current_balance, total_points_earned, total_points_redeemed')
    .eq('customer_id', params.customer_id)
    .maybeSingle();

  if (existing) {
    await supabase
      .from('rewards')
      .update({
        current_balance: Math.max(0, (existing.current_balance ?? 0) - pointsRedeemed + pointsGranted),
        total_points_earned: (existing.total_points_earned ?? 0) + pointsGranted,
        total_points_redeemed: (existing.total_points_redeemed ?? 0) + pointsRedeemed,
        last_updated: new Date().toISOString(),
      })
      .eq('reward_id', existing.reward_id);
  } else if (pointsGranted > 0) {
    await supabase.from('rewards').insert({
      customer_id: params.customer_id,
      current_balance: Math.max(0, pointsGranted - pointsRedeemed),
      total_points_earned: pointsGranted,
      total_points_redeemed: pointsRedeemed,
    });
  }

  if (pointsGranted > 0) {
    await supabase.from('point_transactions').insert({
      reward_id,
      customer_id: params.customer_id,
      shop_id: params.shop_id,
      service_record_id: params.service_record_id ?? null,
      transaction_type: 'earned',
      point_amount: pointsGranted,
      notes: 'Points earned for completed service',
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
      notes: 'Points redeemed as discount',
    });
  }
}

export async function debitGlobalPoints(params: {
  customer_id: string;
  shop_id: string;
  amount: number;
  notes?: string;
}): Promise<boolean> {
  const amount = Math.max(0, Math.floor(params.amount));
  if (amount <= 0) return true;

  const { data: rewards } = await supabase
    .from('rewards')
    .select('reward_id, current_balance, total_points_redeemed')
    .eq('customer_id', params.customer_id)
    .maybeSingle();

  if (!rewards || (rewards.current_balance ?? 0) < amount) return false;

  const { data: updated, error } = await supabase
    .from('rewards')
    .update({
      current_balance: rewards.current_balance - amount,
      total_points_redeemed: (rewards.total_points_redeemed ?? 0) + amount,
      last_updated: new Date().toISOString(),
    })
    .eq('reward_id', rewards.reward_id)
    .gte('current_balance', amount)
    .select('reward_id')
    .maybeSingle();

  if (error) throw error;
  if (!updated) return false;

  await supabase.from('point_transactions').insert({
    reward_id: rewards.reward_id,
    customer_id: params.customer_id,
    shop_id: params.shop_id,
    transaction_type: 'redeemed',
    point_amount: amount,
    notes: params.notes ?? 'Points redeemed',
  });

  return true;
}

export async function refundGlobalPoints(params: {
  customer_id: string;
  shop_id: string;
  amount: number;
  notes?: string;
}): Promise<void> {
  const amount = Math.max(0, Math.floor(params.amount));
  if (amount <= 0) return;

  const reward_id = await ensureReward(params.customer_id);

  const { data: rewards } = await supabase
    .from('rewards')
    .select('current_balance, total_points_redeemed')
    .eq('customer_id', params.customer_id)
    .maybeSingle();

  if (!rewards) return;

  await supabase
    .from('rewards')
    .update({
      current_balance: (rewards.current_balance ?? 0) + amount,
      total_points_redeemed: Math.max(0, (rewards.total_points_redeemed ?? 0) - amount),
      last_updated: new Date().toISOString(),
    })
    .eq('reward_id', reward_id);

  await supabase.from('point_transactions').insert({
    reward_id,
    customer_id: params.customer_id,
    shop_id: params.shop_id,
    transaction_type: 'adjusted',
    point_amount: amount,
    notes: params.notes ?? 'Points refunded',
  });
}
