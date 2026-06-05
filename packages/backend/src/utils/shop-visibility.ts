import supabase from '../config/supabase';

/** owner_profile.owner_id values whose users.is_active is true */
export async function getActiveOwnerProfileIds(): Promise<Set<string>> {
  const { data: profiles, error: profileErr } = await supabase
    .from('owner_profile')
    .select('owner_id, user_id');

  if (profileErr) throw profileErr;
  if (!profiles?.length) return new Set();

  const userIds = profiles.map((p) => p.user_id as string);
  const { data: users, error: userErr } = await supabase
    .from('users')
    .select('user_id, is_active')
    .in('user_id', userIds);

  if (userErr) throw userErr;

  const activeUserIds = new Set(
    (users ?? []).filter((u) => u.is_active !== false).map((u) => u.user_id as string)
  );

  return new Set(
    profiles
      .filter((p) => activeUserIds.has(p.user_id as string))
      .map((p) => p.owner_id as string)
  );
}

/**
 * Keeps shop rows whose business is tied to an owner with users.is_active !== false.
 * Used by public /maps/shops and admin map sync so removed/suspended owners disappear.
 */
export async function filterShopProfilesToActiveOwners<T extends { business_id?: string | null }>(
  shops: T[],
): Promise<T[]> {
  if (!shops.length) return [];

  const activeOwnerIds = await getActiveOwnerProfileIds();
  const businessIds = [
    ...new Set(shops.map((s) => s.business_id).filter((id): id is string => Boolean(id))),
  ];
  if (!businessIds.length) return [];

  const { data: businesses, error } = await supabase
    .from('approved_business_records')
    .select('business_id, owner_id')
    .in('business_id', businessIds);

  if (error) throw error;

  const visibleBusinessIds = new Set(
    (businesses ?? [])
      .filter((b) => activeOwnerIds.has(b.owner_id as string))
      .map((b) => b.business_id as string),
  );

  return shops.filter(
    (s) => s.business_id != null && visibleBusinessIds.has(s.business_id as string),
  );
}

/** False when the shop's owner account is suspended (users.is_active = false). */
export async function isShopVisibleToPublic(shop_id: string): Promise<boolean> {
  const { data: shop, error } = await supabase
    .from('shop_profiles')
    .select('shop_id, business_id')
    .eq('shop_id', shop_id)
    .maybeSingle();

  if (error) throw error;
  if (!shop?.business_id) return false;

  const { data: business, error: bizErr } = await supabase
    .from('approved_business_records')
    .select('owner_id')
    .eq('business_id', shop.business_id)
    .maybeSingle();

  if (bizErr) throw bizErr;
  if (!business?.owner_id) return false;

  const activeOwners = await getActiveOwnerProfileIds();
  return activeOwners.has(business.owner_id as string);
}
