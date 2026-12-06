import supabase from '../config/supabase';
import { getActiveOwnerProfileIds } from './shop-visibility';
import { enrichShopsWithGallery } from './shop-gallery';
import { computeShopIsOpen, computeEffectiveShopOpen, getShopQueueCapacity } from './shop-hours';
import {
  uniqueLabelsCaseInsensitive,
  sanitizePublicAddress,
  isPlaceholderPublicShop,
  resolveCateredVehicles,
} from './map-public';
import {
  resolveServicePricingAndDuration,
  parseServiceCatalog,
  VehicleSizeCategory,
  inferVehicleSize,
} from './service-catalog';

export interface RecommendationVehicleInput {
  vehicle_size?: string | null; // 'Small' | 'Medium' | 'Big'
  vehicle_type?: string | null;
  vehicle_model?: string | null;
  plate_number?: string | null;
  nickname?: string | null;
  service_names?: string[];
  service_ids?: string[];
}

export interface RecommendationQuery {
  user_lat?: number | null;
  user_lng?: number | null;
  vehicles?: RecommendationVehicleInput[];
  desired_services?: string[];
  date?: string | null;
  user_id?: string | null;
}

export interface RecommendedShopItem {
  shop_id: string;
  shop_name: string;
  shop_address: string;
  shop_photo_url: string | null;
  photo_urls: string[];
  latitude: number;
  longitude: number;
  contact_number: string | null;
  owner_name: string | null;
  distance_km: number | null;
  distance_formatted: string | null;
  avg_rating: string;
  is_open: boolean;
  manual_status: string;
  accepting_bookings: boolean;
  queue_count: number;
  queue_capacity: number;
  washing_bays: number;
  catered_vehicles: string[];
  match_status: 'full_match' | 'partial_match' | 'no_match';
  match_percentage: number;
  matched_services: Array<{
    service_id: string;
    service_name: string;
    requested_name: string;
  }>;
  missing_services: string[];
  total_price: number;
  subtotal_per_vehicle: Array<{
    vehicle_index: number;
    vehicle_size: VehicleSizeCategory;
    vehicle_type: string;
    price: number;
    duration_minutes: number;
    services: Array<{
      service_id: string;
      service_name: string;
      price: number;
      duration_minutes: number;
    }>;
  }>;
  total_workload_minutes: number;
  estimated_duration_minutes: number;
  badges: string[];
  recommendation_reasons: string[];
  match_score: number;
  is_saved: boolean;
  available_services: any[];
}

export interface CatalogServiceSummary {
  service_name: string;
  description: string;
  inclusions: string[];
  compatible_sizes: VehicleSizeCategory[];
  sample_price_small: number;
  sample_price_medium: number;
  sample_price_big: number;
  avg_duration_minutes: number;
  shop_count: number;
}

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371; // km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function normalizeServiceName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function serviceMatches(shopServiceName: string, targetName: string): boolean {
  const sNorm = normalizeServiceName(shopServiceName);
  const tNorm = normalizeServiceName(targetName);
  if (sNorm === tNorm) return true;
  if (sNorm.includes(tNorm) || tNorm.includes(sNorm)) return true;

  // Key phrase equivalence (e.g. 'basic' matches 'basic wash', 'wax' matches 'car wax')
  const keywords = ['basic', 'premium', 'detail', 'interior', 'wax', 'vacuum', 'underchassis', 'engine', 'polish'];
  for (const kw of keywords) {
    if (sNorm.includes(kw) && tNorm.includes(kw)) return true;
  }
  return false;
}

/**
 * Recommends shops based on vehicles, desired services, and user location
 */
export async function getRecommendedShops(
  query: RecommendationQuery
): Promise<{
  success: boolean;
  recommended_shops: RecommendedShopItem[];
  total_matched_shops: number;
  summary: {
    requested_vehicles_count: number;
    requested_services_count: number;
    user_location_provided: boolean;
  };
}> {
  // 1. Fetch approved business records & active owners
  const { data: approvedRecords, error: approvedErr } = await supabase
    .from('approved_business_records')
    .select('business_id, owner_id');
  if (approvedErr) throw approvedErr;

  const activeOwnerIds = await getActiveOwnerProfileIds();
  const visibleApproved = (approvedRecords || []).filter((row: any) =>
    activeOwnerIds.has(row.owner_id as string)
  );
  const approvedBusinessIds = visibleApproved.map((row: any) => row.business_id);

  if (approvedBusinessIds.length === 0) {
    return {
      success: true,
      recommended_shops: [],
      total_matched_shops: 0,
      summary: {
        requested_vehicles_count: query.vehicles?.length ?? 1,
        requested_services_count: query.desired_services?.length ?? 0,
        user_location_provided: query.user_lat != null && query.user_lng != null,
      },
    };
  }

  // 2. Fetch shop profiles
  const { data: shopRows, error: shopErr } = await supabase
    .from('shop_profiles')
    .select(
      'shop_id, business_id, shop_name, shop_address, latitude, longitude, contact_number, queue_capacity, washing_bays, shop_photo_url, updated_at, created_at, manual_status, rules_description, shop_description'
    )
    .in('business_id', approvedBusinessIds)
    .not('latitude', 'is', null)
    .not('longitude', 'is', null)
    .order('updated_at', { ascending: false });
  if (shopErr) throw shopErr;

  const validShops = (shopRows || []).filter((s) => !isPlaceholderPublicShop(s));
  const shopIds = validShops.map((s) => s.shop_id);
  const ownerIds = Array.from(new Set(visibleApproved.map((row: any) => row.owner_id)));

  const enrichedShopRows = await enrichShopsWithGallery(validShops);
  const shopPhotoUrlsById = new Map(
    enrichedShopRows.map((s) => [s.shop_id, s.photo_urls ?? []] as const)
  );

  // 3. Parallel fetch services, hours, ratings, queue counts, saved
  const [
    { data: allServices },
    { data: allHours },
    { data: ratingsData },
    { data: queueCounts },
    { data: ownerRows },
    { data: savedData },
  ] = await Promise.all([
    supabase
      .from('services')
      .select('service_id, shop_id, service_name, service_description, price, estimated_duration_minutes, is_active')
      .in('shop_id', shopIds)
      .eq('is_active', true),
    supabase.from('operating_hours').select('*').in('shop_id', shopIds),
    supabase.from('feedbacks').select('shop_id, emoji_rating').in('shop_id', shopIds),
    supabase
      .from('queue')
      .select('shop_id, queue_status')
      .in('shop_id', shopIds)
      .in('queue_status', ['waiting', 'called', 'in_service']),
    supabase
      .from('owner_profile')
      .select('owner_id, full_name')
      .in('owner_id', ownerIds.length > 0 ? ownerIds : ['00000000-0000-0000-0000-000000000000']),
    query.user_id
      ? supabase.from('saved_shops').select('shop_id').eq('user_id', query.user_id)
      : Promise.resolve({ data: [] }),
  ]);

  // Aggregate lookup maps
  const servicesByShop = new Map<string, any[]>();
  (allServices || []).forEach((svc) => {
    const list = servicesByShop.get(svc.shop_id) || [];
    list.push(parseServiceCatalog(svc));
    servicesByShop.set(svc.shop_id, list);
  });

  const hoursByShop = new Map<string, any[]>();
  (allHours || []).forEach((h) => {
    const list = hoursByShop.get(h.shop_id) || [];
    list.push(h);
    hoursByShop.set(h.shop_id, list);
  });

  const ratingMap = new Map<string, string>();
  if (ratingsData && ratingsData.length > 0) {
    const counts: Record<string, Record<string, number>> = {};
    ratingsData.forEach((r: any) => {
      if (!r.emoji_rating) return;
      if (!counts[r.shop_id]) counts[r.shop_id] = {};
      counts[r.shop_id][r.emoji_rating] = (counts[r.shop_id][r.emoji_rating] || 0) + 1;
    });
    Object.entries(counts).forEach(([shopId, emojiCounts]) => {
      const sorted = Object.entries(emojiCounts).sort((a, b) => b[1] - a[1]);
      if (sorted.length > 0) ratingMap.set(shopId, sorted[0][0]);
    });
  }

  const queueCountMap = new Map<string, number>();
  (queueCounts || []).forEach((q: any) => {
    queueCountMap.set(q.shop_id, (queueCountMap.get(q.shop_id) || 0) + 1);
  });

  const businessById = new Map(visibleApproved.map((row: any) => [row.business_id, row]));
  const ownerById = new Map((ownerRows || []).map((row: any) => [row.owner_id, row]));
  const savedShopIds = new Set<string>((savedData || []).map((s: any) => s.shop_id));

  // Normalize requested vehicles
  const vehiclesInput: RecommendationVehicleInput[] =
    query.vehicles && query.vehicles.length > 0
      ? query.vehicles
      : [
          {
            vehicle_size: 'Medium',
            vehicle_type: 'Sedan',
            service_names: query.desired_services && query.desired_services.length > 0
              ? query.desired_services
              : ['Basic Wash'],
          },
        ];

  // Desired services across all vehicles
  const desiredServicesPool = new Set<string>();
  if (Array.isArray(query.desired_services)) {
    query.desired_services.forEach((s) => desiredServicesPool.add(s.trim()));
  }
  vehiclesInput.forEach((v) => {
    if (Array.isArray(v.service_names)) {
      v.service_names.forEach((sn) => desiredServicesPool.add(sn.trim()));
    }
  });
  if (desiredServicesPool.size === 0) {
    desiredServicesPool.add('Basic Wash');
  }
  const desiredServicesList = Array.from(desiredServicesPool);

  // Evaluate each shop
  const recommendedShops: RecommendedShopItem[] = [];

  for (const shop of enrichedShopRows) {
    const business = businessById.get(shop.business_id);
    const owner = business ? ownerById.get(business.owner_id) : null;
    const availableServices = servicesByShop.get(shop.shop_id) || [];
    const shopServices = availableServices.filter((service) => service.service_kind !== 'addon');
    const shopHours = hoursByShop.get(shop.shop_id) || [];
    const manualStatus = String(shop.manual_status || 'open').toLowerCase();
    const isOpen = computeEffectiveShopOpen(shopHours, manualStatus);
    const acceptingBookings = manualStatus !== 'busy';

    const serviceNames = shopServices.map((s) => s.service_name);
    const cateredVehicles = resolveCateredVehicles(shop, serviceNames);

    // Compute distance
    let distanceKm: number | null = null;
    let distanceFormatted: string | null = null;
    if (
      query.user_lat != null &&
      query.user_lng != null &&
      shop.latitude != null &&
      shop.longitude != null
    ) {
      distanceKm = Math.round(
        haversineKm(
          Number(query.user_lat),
          Number(query.user_lng),
          Number(shop.latitude),
          Number(shop.longitude)
        ) * 10
      ) / 10;
      distanceFormatted =
        distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m` : `${distanceKm} km`;
    }

    // Match requested services against shop services
    const matchedServicesMap = new Map<string, any>();
    const missingServices: string[] = [];

    for (const desired of desiredServicesList) {
      const found = shopServices.find((s) => serviceMatches(s.service_name, desired));
      if (found) {
        matchedServicesMap.set(desired, found);
      } else {
        missingServices.push(desired);
      }
    }

    const totalDesired = desiredServicesList.length;
    const matchedCount = matchedServicesMap.size;
    const matchPercentage = totalDesired > 0 ? Math.round((matchedCount / totalDesired) * 100) : 100;
    const matchStatus: 'full_match' | 'partial_match' | 'no_match' =
      matchedCount === totalDesired
        ? 'full_match'
        : matchedCount > 0
        ? 'partial_match'
        : 'no_match';

    // Calculate vehicle pricing and duration breakdown
    let grandTotalPrice = 0;
    let totalWorkloadMinutes = 0;
    const vehicleMaxDurations: number[] = [];
    const subtotalPerVehicle: RecommendedShopItem['subtotal_per_vehicle'] = [];

    vehiclesInput.forEach((v, idx) => {
      const vSize: VehicleSizeCategory =
        v.vehicle_size === 'Small' || v.vehicle_size === 'Big' || v.vehicle_size === 'Medium'
          ? (v.vehicle_size as VehicleSizeCategory)
          : inferVehicleSize(v.vehicle_type, v.vehicle_model);

      const requestedForThisVeh =
        v.service_names && v.service_names.length > 0
          ? v.service_names
          : desiredServicesList;

      let vehPrice = 0;
      let vehDuration = 0;
      const vehServicesDetail: Array<{
        service_id: string;
        service_name: string;
        price: number;
        duration_minutes: number;
      }> = [];

      for (const reqSvc of requestedForThisVeh) {
        const matched = shopServices.find(
          (s) =>
            serviceMatches(s.service_name, reqSvc) ||
            (v.service_ids && v.service_ids.includes(s.service_id))
        );
        if (matched) {
          const pricing = resolveServicePricingAndDuration(
            matched,
            vSize,
            v.vehicle_type,
            v.vehicle_model
          );
          vehPrice += pricing.price;
          vehDuration += pricing.duration_minutes;
          vehServicesDetail.push({
            service_id: matched.service_id,
            service_name: matched.service_name,
            price: pricing.price,
            duration_minutes: pricing.duration_minutes,
          });
        }
      }

      // If no requested services matched at all for this vehicle, fallback to shop's first active service or default
      if (vehServicesDetail.length === 0 && shopServices.length > 0) {
        const fallbackSvc = shopServices[0];
        const pricing = resolveServicePricingAndDuration(
          fallbackSvc,
          vSize,
          v.vehicle_type,
          v.vehicle_model
        );
        vehPrice += pricing.price;
        vehDuration += pricing.duration_minutes;
        vehServicesDetail.push({
          service_id: fallbackSvc.service_id,
          service_name: fallbackSvc.service_name,
          price: pricing.price,
          duration_minutes: pricing.duration_minutes,
        });
      }

      grandTotalPrice += vehPrice;
      totalWorkloadMinutes += vehDuration;
      vehicleMaxDurations.push(vehDuration);

      subtotalPerVehicle.push({
        vehicle_index: idx,
        vehicle_size: vSize,
        vehicle_type: v.vehicle_type || 'Vehicle',
        price: vehPrice,
        duration_minutes: vehDuration,
        services: vehServicesDetail,
      });
    });

    // Composite estimated duration considering bays
    const bays = Math.max(1, Number(shop.washing_bays || 1));
    let estimatedDurationMinutes = 45;
    if (vehicleMaxDurations.length > 0) {
      if (bays >= vehicleMaxDurations.length) {
        // Parallel washing
        estimatedDurationMinutes = Math.max(...vehicleMaxDurations) + 5;
      } else {
        // Wave/sequential washing
        const waves = Math.ceil(vehicleMaxDurations.length / bays);
        const avgDur =
          vehicleMaxDurations.reduce((a, b) => a + b, 0) / vehicleMaxDurations.length;
        estimatedDurationMinutes = Math.round(waves * avgDur) + 5;
      }
    }

    // Recommendation scoring
    let matchScore = 0;
    if (matchStatus === 'full_match') matchScore += 60;
    else if (matchStatus === 'partial_match') matchScore += 30 * (matchPercentage / 100);

    if (isOpen) matchScore += 15;
    if (acceptingBookings) matchScore += 10;

    if (distanceKm != null) {
      if (distanceKm <= 2) matchScore += 25;
      else if (distanceKm <= 5) matchScore += 18;
      else if (distanceKm <= 10) matchScore += 10;
      else matchScore += Math.max(0, 5 - Math.round(distanceKm / 5));
    } else {
      matchScore += 10; // neutral if no location provided
    }

    const rating = ratingMap.get(shop.shop_id) || 'Good';
    if (rating === 'Excellent' || rating === 'Very Good' || rating === '5' || rating === '4.5') {
      matchScore += 15;
    } else {
      matchScore += 8;
    }

    // Badges & Reasons
    const badges: string[] = [];
    const reasons: string[] = [];

    if (matchStatus === 'full_match') {
      badges.push('🏆 Full Service Match');
      reasons.push(`Offers all ${totalDesired} requested services`);
    } else if (matchStatus === 'partial_match') {
      badges.push(`⚠️ ${matchedCount}/${totalDesired} Services`);
      reasons.push(
        `Offers ${matchedCount} of ${totalDesired} services. Missing: ${missingServices.join(', ')}`
      );
    } else {
      reasons.push(`No exact service matches found`);
    }

    if (distanceFormatted) {
      reasons.push(`Located ${distanceFormatted} away`);
    }

    if (grandTotalPrice > 0) {
      reasons.push(
        `Total estimated ₱${grandTotalPrice.toFixed(0)} for ${vehiclesInput.length} vehicle(s)`
      );
    }

    if (bays > 1) {
      reasons.push(`${bays} washing bays for faster multi-car turnover`);
    }

    if (isOpen) {
      reasons.push('Currently open and ready for bookings');
    }

    recommendedShops.push({
      shop_id: shop.shop_id,
      shop_name: shop.shop_name,
      shop_address: sanitizePublicAddress(shop.shop_address) || shop.shop_address,
      shop_photo_url: shop.shop_photo_url || null,
      photo_urls: shopPhotoUrlsById.get(shop.shop_id) ?? [],
      latitude: shop.latitude,
      longitude: shop.longitude,
      contact_number: shop.contact_number,
      owner_name: owner?.full_name || null,
      distance_km: distanceKm,
      distance_formatted: distanceFormatted,
      avg_rating: rating,
      is_open: isOpen,
      manual_status: ['open', 'busy', 'closed'].includes(manualStatus) ? manualStatus : 'open',
      accepting_bookings: acceptingBookings,
      queue_count: queueCountMap.get(shop.shop_id) || 0,
      queue_capacity: getShopQueueCapacity(shop),
      washing_bays: bays,
      catered_vehicles: cateredVehicles,
      match_status: matchStatus,
      match_percentage: matchPercentage,
      matched_services: Array.from(matchedServicesMap.entries()).map(([req, svc]) => ({
        service_id: svc.service_id,
        service_name: svc.service_name,
        requested_name: req,
      })),
      missing_services: missingServices,
      total_price: grandTotalPrice,
      subtotal_per_vehicle: subtotalPerVehicle,
      total_workload_minutes: totalWorkloadMinutes,
      estimated_duration_minutes: estimatedDurationMinutes,
      badges,
      recommendation_reasons: reasons,
      match_score: matchScore,
      is_saved: savedShopIds.has(shop.shop_id),
      available_services: availableServices,
    });
  }

  // Sort by match score descending
  recommendedShops.sort((a, b) => b.match_score - a.match_score);

  // Assign relative superlative badges (Nearest, Best Value, Fastest)
  if (recommendedShops.length > 0) {
    // Nearest
    const shopsWithDist = recommendedShops.filter((s) => s.distance_km != null);
    if (shopsWithDist.length > 0) {
      const nearest = [...shopsWithDist].sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999))[0];
      if (!nearest.badges.some((b) => b.includes('Nearest'))) {
        nearest.badges.unshift(`📍 Nearest (${nearest.distance_formatted})`);
      }
    }

    // Best Value (lowest price among full match)
    const fullMatches = recommendedShops.filter((s) => s.match_status === 'full_match' && s.total_price > 0);
    if (fullMatches.length > 0) {
      const lowestPrice = [...fullMatches].sort((a, b) => a.total_price - b.total_price)[0];
      if (!lowestPrice.badges.some((b) => b.includes('Best Value'))) {
        lowestPrice.badges.push(`💰 Best Value (₱${lowestPrice.total_price})`);
      }
    }

    // Top rank get Best Overall Match
    if (recommendedShops[0].match_status === 'full_match') {
      if (!recommendedShops[0].badges.some((b) => b.includes('Top Pick'))) {
        recommendedShops[0].badges.unshift('🌟 Top Recommended');
      }
    }
  }

  return {
    success: true,
    recommended_shops: recommendedShops,
    total_matched_shops: recommendedShops.length,
    summary: {
      requested_vehicles_count: vehiclesInput.length,
      requested_services_count: desiredServicesList.length,
      user_location_provided: query.user_lat != null && query.user_lng != null,
    },
  };
}

/**
 * Returns distinct global catalog services across all approved shops
 * for Option B (Select Service First)
 */
export async function getGlobalServiceCatalog(): Promise<{
  success: boolean;
  services: CatalogServiceSummary[];
  vehicle_size_guidance: Record<VehicleSizeCategory, {
    description: string;
    examples: string[];
    recommended_services: string[];
  }>;
}> {
  const { data: approvedRecords } = await supabase
    .from('approved_business_records')
    .select('business_id, owner_id');
  const activeOwnerIds = await getActiveOwnerProfileIds();
  const visibleApproved = (approvedRecords || []).filter((row: any) =>
    activeOwnerIds.has(row.owner_id as string)
  );
  const approvedBusinessIds = visibleApproved.map((row: any) => row.business_id);

  if (approvedBusinessIds.length === 0) {
    return {
      success: true,
      services: [],
      vehicle_size_guidance: DEFAULT_SIZE_GUIDANCE,
    };
  }

  const { data: shops } = await supabase
    .from('shop_profiles')
    .select('shop_id')
    .in('business_id', approvedBusinessIds);
  const shopIds = (shops || []).map((s) => s.shop_id);

  const { data: serviceRows } = await supabase
    .from('services')
    .select('service_id, shop_id, service_name, service_description, price, estimated_duration_minutes, is_active')
    .in('shop_id', shopIds)
    .eq('is_active', true);

  const catalogMap = new Map<
    string,
    {
      service_name: string;
      descriptions: string[];
      inclusionsSet: Set<string>;
      smallPrices: number[];
      medPrices: number[];
      bigPrices: number[];
      durations: number[];
      shopIds: Set<string>;
    }
  >();

  (serviceRows || []).forEach((row) => {
    const parsed = parseServiceCatalog(row);
    if (parsed.service_kind === 'addon') return;
    const key = normalizeServiceName(parsed.service_name || '');
    if (!key) return;

    let entry = catalogMap.get(key);
    if (!entry) {
      entry = {
        service_name: parsed.service_name,
        descriptions: [],
        inclusionsSet: new Set<string>(),
        smallPrices: [],
        medPrices: [],
        bigPrices: [],
        durations: [],
        shopIds: new Set<string>(),
      };
      catalogMap.set(key, entry);
    }

    if (parsed.description && !entry.descriptions.includes(parsed.description)) {
      entry.descriptions.push(parsed.description);
    }
    (parsed.inclusions || []).forEach((inc: string) => entry!.inclusionsSet.add(inc));
    if (parsed.price_small > 0) entry.smallPrices.push(parsed.price_small);
    if (parsed.price_medium > 0) entry.medPrices.push(parsed.price_medium);
    if (parsed.price_big > 0) entry.bigPrices.push(parsed.price_big);
    if (parsed.duration_medium > 0) entry.durations.push(parsed.duration_medium);
    entry.shopIds.add(row.shop_id);
  });

  const avg = (nums: number[], fallback: number) =>
    nums.length > 0 ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : fallback;

  const services: CatalogServiceSummary[] = Array.from(catalogMap.values()).map((entry) => ({
    service_name: entry.service_name,
    description:
      entry.descriptions[0] ||
      `Professional ${entry.service_name} tailored for all vehicle types.`,
    inclusions: Array.from(entry.inclusionsSet).slice(0, 8),
    compatible_sizes: ['Small', 'Medium', 'Big'],
    sample_price_small: avg(entry.smallPrices, 150),
    sample_price_medium: avg(entry.medPrices, 200),
    sample_price_big: avg(entry.bigPrices, 280),
    avg_duration_minutes: avg(entry.durations, 40),
    shop_count: entry.shopIds.size,
  }));

  // Sort by shop popularity
  services.sort((a, b) => b.shop_count - a.shop_count);

  return {
    success: true,
    services,
    vehicle_size_guidance: DEFAULT_SIZE_GUIDANCE,
  };
}

const DEFAULT_SIZE_GUIDANCE: Record<
  VehicleSizeCategory,
  {
    description: string;
    examples: string[];
    recommended_services: string[];
  }
> = {
  Small: {
    description: 'Compact cars, hatchbacks, and micro-sedans. Fast wash turnaround with gentle foam application.',
    examples: ['Toyota Wigo', 'Mitsubishi Mirage', 'Honda Brio', 'Suzuki Celerio', 'Kia Picanto'],
    recommended_services: ['Basic Wash', 'Express Body Wax', 'Interior Vacuuming'],
  },
  Medium: {
    description: 'Standard sedans, compact crossovers, and mid-size wagons. Full exterior scrub & interior freshening.',
    examples: ['Toyota Vios', 'Honda City', 'Honda Civic', 'Toyota Corolla', 'Mazda 3', 'Hyundai Elantra'],
    recommended_services: ['Basic Wash', 'Premium Wash', 'Interior Vacuuming', 'Tire & Rim Gloss'],
  },
  Big: {
    description: 'Large SUVs, pickups, vans, and commercial MPVs. High-clearance chassis wash and deep surface decontamination.',
    examples: ['Toyota Fortuner', 'Mitsubishi Montero', 'Toyota Hilux', 'Ford Ranger', 'Toyota Hiace', 'Nissan Navara'],
    recommended_services: ['Premium Wash', 'Underchassis Wash', 'Engine Bay Cleaning', 'Deep Interior Detailing'],
  },
};
