import supabase from '../config/supabase';

/** Resolve customer_id for the authenticated user. */
export async function getCustomerIdForUser(userId: string): Promise<string | null> {
  const { data } = await supabase
    .from('customer_profile')
    .select('customer_id')
    .eq('user_id', userId)
    .maybeSingle();
  return data?.customer_id ?? null;
}

/** Resolve shop_id for an owner user (latest approved business). */
export async function getOwnerShopIdForUser(userId: string): Promise<string | null> {
  const { data: ownerProfile } = await supabase
    .from('owner_profile')
    .select('owner_id')
    .eq('user_id', userId)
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

/** Ensure shop_id belongs to the owner user. */
export async function assertOwnerOwnsShop(userId: string, shopId: string): Promise<boolean> {
  const ownerShopId = await getOwnerShopIdForUser(userId);
  return ownerShopId === shopId;
}

/** Ensure customer_id matches authenticated user. */
export async function assertCustomerSelf(userId: string, customerId: string): Promise<boolean> {
  const cid = await getCustomerIdForUser(userId);
  return cid === customerId;
}
