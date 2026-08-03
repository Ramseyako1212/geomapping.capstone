import { SupabaseClient } from '@supabase/supabase-js';

function isMissingTableError(error: unknown): boolean {
  const msg = String((error as { message?: string })?.message ?? '').toLowerCase();
  return msg.includes('schema cache') || msg.includes('does not exist');
}

/** Delete shop-scoped rows that block shop_profiles removal (RESTRICT FKs). */
export async function purgeShopById(supabase: SupabaseClient, shopId: string): Promise<void> {
  const orderedTables = [
    'analysis_results',
    'feedbacks',
    'point_transactions',
    'service_records',
    'queue',
    'walk_ins',
    'appointments',
    'employees',
    'operating_hours',
    'services',
    'shop_gallery_photos',
    'announcements',
    'customer_shop_rewards',
  ] as const;

  for (const table of orderedTables) {
    const { error } = await supabase.from(table).delete().eq('shop_id', shopId);
    if (error && !isMissingTableError(error)) throw error;
  }

  const { error: shopErr } = await supabase.from('shop_profiles').delete().eq('shop_id', shopId);
  if (shopErr) throw shopErr;
}

/** Remove all business / shop data for an owner before deleting the user login. */
export async function purgeOwnerBusinessData(
  supabase: SupabaseClient,
  ownerId: string
): Promise<void> {
  const { data: businesses, error: bizListErr } = await supabase
    .from('approved_business_records')
    .select('business_id')
    .eq('owner_id', ownerId);

  if (bizListErr) throw bizListErr;

  for (const row of businesses ?? []) {
    const { data: shop, error: shopLookupErr } = await supabase
      .from('shop_profiles')
      .select('shop_id')
      .eq('business_id', row.business_id)
      .maybeSingle();

    if (shopLookupErr) throw shopLookupErr;
    if (shop?.shop_id) {
      await purgeShopById(supabase, shop.shop_id);
    }
  }

  const { error: pendingErr } = await supabase
    .from('pending_shop_registrations')
    .delete()
    .eq('owner_id', ownerId);
  if (pendingErr) throw pendingErr;

  const { error: approvedErr } = await supabase
    .from('approved_business_records')
    .delete()
    .eq('owner_id', ownerId);
  if (approvedErr) throw approvedErr;
}
