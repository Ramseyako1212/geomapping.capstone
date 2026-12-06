/**
 * Service Catalog Utility
 * Supports Small, Medium, and Big vehicle size categories with
 * separate prices, estimated durations, and service inclusions.
 */

export type VehicleSizeCategory = 'Small' | 'Medium' | 'Big';

export interface VehicleSizeTier {
  price: number;
  duration_minutes: number;
  enabled: boolean;
}

export interface ServiceTiers {
  small: VehicleSizeTier;
  medium: VehicleSizeTier;
  big: VehicleSizeTier;
}

export interface ParsedServiceCatalog {
  description: string;
  inclusions: string[];
  tiers: ServiceTiers;
  size_pricing: ServiceTiers; // alias for convenient access
  price_small: number;
  price_medium: number;
  price_big: number;
  duration_small: number;
  duration_medium: number;
  duration_big: number;
}

export const DEFAULT_VEHICLE_SIZE_MAPPING = {
  small: ['Hatchback', 'Compact', 'Motorcycle', 'Sedan (Small)', 'Wigo', 'Brio', 'Mirage', 'Celerio'],
  medium: ['Sedan', 'Crossover', 'SUV', 'CUV', 'Vios', 'City', 'Civic', 'Altis', 'Corolla'],
  big: ['Pickup', 'Van', 'Large SUV', 'MPV', 'Truck', 'Fortuner', 'Montero', 'Hilux', 'Hiace', 'Navara'],
};

/**
 * Standard suggested inclusions for car wash services
 */
export const SAMPLE_SERVICE_INCLUSIONS: Record<string, string[]> = {
  'Basic Wash': [
    'Exterior washing',
    'Soap application and rinsing',
    'Exterior drying',
    'Basic tire cleaning',
  ],
  'Premium Wash': [
    'Exterior washing',
    'Interior vacuuming',
    'Dashboard cleaning',
    'Tire and wheel cleaning',
    'Exterior drying',
  ],
};

/**
 * Infer vehicle size (Small, Medium, Big) from vehicle type and/or model
 */
export function inferVehicleSize(
  vehicleType?: string | null,
  vehicleModel?: string | null
): VehicleSizeCategory {
  const text = `${vehicleType ?? ''} ${vehicleModel ?? ''}`.toLowerCase();

  // Check for Big keywords
  if (
    text.includes('big') ||
    text.includes('large') ||
    text.includes('van') ||
    text.includes('pickup') ||
    text.includes('truck') ||
    text.includes('mpv') ||
    text.includes('fortuner') ||
    text.includes('montero') ||
    text.includes('hilux') ||
    text.includes('ranger') ||
    text.includes('d-max') ||
    text.includes('navara') ||
    text.includes('hiace') ||
    text.includes('urvan') ||
    text.includes('starex') ||
    text.includes('land cruiser') ||
    text.includes('patrol') ||
    text.includes('innova')
  ) {
    return 'Big';
  }

  // Check for Small keywords
  if (
    text.includes('small') ||
    text.includes('hatchback') ||
    text.includes('compact') ||
    text.includes('motor') ||
    text.includes('bike') ||
    text.includes('2 wheeler') ||
    text.includes('wigo') ||
    text.includes('brio') ||
    text.includes('picanto') ||
    text.includes('celerio') ||
    text.includes('spark') ||
    text.includes('mirage') ||
    text.includes('yaris') ||
    text.includes('swift') ||
    text.includes('jazz') ||
    text.includes('mini')
  ) {
    return 'Small';
  }

  // Default to Medium (Sedans, regular CUV/SUVs)
  return 'Medium';
}

/**
 * Parse a raw service row from DB into structured catalog data with
 * description, inclusions, and Small / Medium / Big tiers.
 * Handles both JSON-encoded metadata and legacy plain-text descriptions safely.
 */
export function parseServiceCatalog(service: any): any {
  if (!service) return service;

  const rawDesc = service.service_description ?? service.description;

  if (rawDesc && typeof rawDesc === 'object') {
    if (typeof (rawDesc as any).serialized === 'string') {
      return parseServiceCatalog({ ...service, service_description: (rawDesc as any).serialized });
    }
  }

  const basePrice = Math.max(0, Number(service.price ?? 0));
  const baseDuration = Math.max(10, Number(service.estimated_duration_minutes ?? 45));

  let serviceKind: 'main' | 'addon' = 'main';
  let compatibleServiceIds: string[] = [];
  let cleanDescription = '';
  let inclusions: string[] = [];
  let tiers: ServiceTiers = {
    small: {
      price: Math.max(0, Math.round(basePrice * 0.85) || basePrice),
      duration_minutes: Math.max(10, Math.round(baseDuration * 0.8) || baseDuration),
      enabled: true,
    },
    medium: {
      price: basePrice,
      duration_minutes: baseDuration,
      enabled: true,
    },
    big: {
      price: Math.max(basePrice, Math.round(basePrice * 1.3) || basePrice + 50),
      duration_minutes: Math.max(baseDuration, Math.round(baseDuration * 1.3) || baseDuration + 15),
      enabled: true,
    },
  };

  if (rawDesc && typeof rawDesc === 'string') {
    const trimmed = rawDesc.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed.service_kind === 'addon') {
          serviceKind = 'addon';
          compatibleServiceIds = normalizeCompatibleServiceIds(parsed.compatible_service_ids);
        }
        if (typeof parsed.description === 'string') {
          cleanDescription = parsed.description;
        }
        if (Array.isArray(parsed.inclusions)) {
          inclusions = parsed.inclusions
            .map((item: any) => String(item).trim())
            .filter((item: string) => item.length > 0);
        }
        const parsedTiers = parsed.tiers || parsed.size_pricing;
        if (parsedTiers && typeof parsedTiers === 'object') {
          const smallTier = parsedTiers.small || parsedTiers.Small;
          if (smallTier) {
            tiers.small = {
              price: Math.max(0, Number(smallTier.price ?? tiers.small.price)),
              duration_minutes: Math.max(5, Number(smallTier.duration_minutes ?? tiers.small.duration_minutes)),
              enabled: smallTier.enabled !== false,
            };
          }
          const medTier = parsedTiers.medium || parsedTiers.Medium;
          if (medTier) {
            tiers.medium = {
              price: Math.max(0, Number(medTier.price ?? tiers.medium.price)),
              duration_minutes: Math.max(5, Number(medTier.duration_minutes ?? tiers.medium.duration_minutes)),
              enabled: medTier.enabled !== false,
            };
          }
          const bigTier = parsedTiers.big || parsedTiers.Big;
          if (bigTier) {
            tiers.big = {
              price: Math.max(0, Number(bigTier.price ?? tiers.big.price)),
              duration_minutes: Math.max(5, Number(bigTier.duration_minutes ?? tiers.big.duration_minutes)),
              enabled: bigTier.enabled !== false,
            };
          }
        }
      } catch {
        cleanDescription = rawDesc;
      }
    } else {
      cleanDescription = rawDesc;
      // If legacy plain-text contains commas, extract them as initial inclusions
      if (rawDesc.includes(',')) {
        inclusions = rawDesc
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
      }
    }
  }

  // If no inclusions were parsed, check sample defaults based on service name
  if (inclusions.length === 0 && serviceKind === 'main') {
    const sName = String(service.service_name || '');
    if (sName.toLowerCase().includes('basic')) {
      inclusions = [...SAMPLE_SERVICE_INCLUSIONS['Basic Wash']];
    } else if (sName.toLowerCase().includes('premium') || sName.toLowerCase().includes('detail')) {
      inclusions = [...SAMPLE_SERVICE_INCLUSIONS['Premium Wash']];
    } else {
      inclusions = ['Exterior washing', 'Soap application and rinsing', 'Exterior drying'];
    }
  }

  return {
    ...service,
    service_description: cleanDescription || (service.service_name ?? 'Car Wash Service'),
    description: cleanDescription || (service.service_name ?? 'Car Wash Service'),
    inclusions,
    service_kind: serviceKind,
    compatible_service_ids: compatibleServiceIds,
    tiers: {
      Small: tiers.small,
      Medium: tiers.medium,
      Big: tiers.big,
      small: tiers.small,
      medium: tiers.medium,
      big: tiers.big,
    },
    size_pricing: tiers,
    price_small: tiers.small.price,
    price_medium: tiers.medium.price,
    price_big: tiers.big.price,
    duration_small: tiers.small.duration_minutes,
    duration_medium: tiers.medium.duration_minutes,
    duration_big: tiers.big.duration_minutes,
  };
}

export function readBookedServices(notes: unknown): Record<string, unknown>[] {
  const tags = String(notes ?? '').matchAll(/\[Services:\s*(\[(?:[^"\]]|"(?:\\.|[^"\\])*")*\])\]/g);
  const tag = Array.from(tags).at(-1);
  if (!tag) return [];
  try {
    const services = JSON.parse(tag[1]);
    return Array.isArray(services)
      ? services.filter((service) => service && typeof service === 'object')
      : [];
  } catch {
    return [];
  }
}

export function getBookedServiceDuration(notes: unknown, fallback: number): number {
  const duration = readBookedServices(notes).reduce((sum, service) => {
    const minutes = Number(service.duration_minutes);
    return Number.isFinite(minutes) && minutes > 0 ? sum + minutes : sum;
  }, 0);
  return duration || fallback;
}

export function isCompatibleAddon(addon: any, mainServiceId: string, vehicleSize: VehicleSizeCategory): boolean {
  return addon.service_kind === 'addon' &&
    addon.compatible_service_ids.includes(mainServiceId) &&
    addon.size_pricing[vehicleSize.toLowerCase()]?.enabled !== false;
}

export function normalizeCompatibleServiceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string')
    .map((id) => id.trim()).filter(Boolean))];
}

/** Store catalog options alongside the existing service description metadata. */
export function serializeServiceCatalog(input: {
  service_kind?: 'main' | 'addon';
  compatible_service_ids?: string[];
  description?: string | null;
  service_description?: string | null;
  inclusions?: string[] | null;
  tiers?: Partial<ServiceTiers> | null;
  size_pricing?: Partial<ServiceTiers> | null;
  price_small?: number | null;
  price_medium?: number | null;
  price_big?: number | null;
  duration_small?: number | null;
  duration_medium?: number | null;
  duration_big?: number | null;
  base_price?: number | null;
  base_duration?: number | null;
}): {
  serialized: string;
  base_price: number;
  base_duration: number;
} {
  const desc = (input.description || input.service_description || '').trim();
  const rawInclusions = Array.isArray(input.inclusions)
    ? input.inclusions.map((i) => String(i).trim()).filter((i) => i.length > 0)
    : [];

  const basePrice = Math.max(
    0,
    Number(input.price_medium ?? input.base_price ?? 200)
  );
  const baseDuration = Math.max(
    10,
    Number(input.duration_medium ?? input.base_duration ?? 45)
  );

  const incomingTiers = input.tiers || input.size_pricing || {};

  const smallPrice = Math.max(
    0,
    Number(input.price_small ?? incomingTiers.small?.price ?? Math.round(basePrice * 0.85))
  );
  const smallDuration = Math.max(
    5,
    Number(input.duration_small ?? incomingTiers.small?.duration_minutes ?? Math.round(baseDuration * 0.8))
  );
  const smallEnabled = incomingTiers.small?.enabled !== false;

  const mediumPrice = Math.max(
    0,
    Number(input.price_medium ?? incomingTiers.medium?.price ?? basePrice)
  );
  const mediumDuration = Math.max(
    5,
    Number(input.duration_medium ?? incomingTiers.medium?.duration_minutes ?? baseDuration)
  );
  const mediumEnabled = incomingTiers.medium?.enabled !== false;

  const bigPrice = Math.max(
    0,
    Number(input.price_big ?? incomingTiers.big?.price ?? Math.round(basePrice * 1.25))
  );
  const bigDuration = Math.max(
    5,
    Number(input.duration_big ?? incomingTiers.big?.duration_minutes ?? baseDuration + 15)
  );
  const bigEnabled = incomingTiers.big?.enabled !== false;

  const catalogPayload = {
    description: desc,
    inclusions: rawInclusions,
    ...(input.service_kind === 'addon' ? {
      service_kind: 'addon',
      compatible_service_ids: normalizeCompatibleServiceIds(input.compatible_service_ids),
    } : {}),
    tiers: {
      small: { price: smallPrice, duration_minutes: smallDuration, enabled: smallEnabled },
      medium: { price: mediumPrice, duration_minutes: mediumDuration, enabled: mediumEnabled },
      big: { price: bigPrice, duration_minutes: bigDuration, enabled: bigEnabled },
    },
  };

  return {
    serialized: JSON.stringify(catalogPayload),
    base_price: mediumPrice,
    base_duration: mediumDuration,
  };
}

/**
 * Resolve the exact price and estimated duration for a selected service
 * and vehicle size category (or inferred from vehicle type/model).
 */
export function resolveServicePricingAndDuration(
  service: any,
  vehicleSize?: string | null,
  vehicleType?: string | null,
  vehicleModel?: string | null
): {
  price: number;
  duration_minutes: number;
  vehicle_size: VehicleSizeCategory;
  estimated_duration_minutes?: number;
  resolved_size?: VehicleSizeCategory;
} {
  const parsed = parseServiceCatalog(service);

  // Normalize requested vehicle size
  let resolvedSize: VehicleSizeCategory;
  const rawSize = (vehicleSize || '').trim().toLowerCase();
  if (rawSize === 'small') {
    resolvedSize = 'Small';
  } else if (rawSize === 'big' || rawSize === 'large') {
    resolvedSize = 'Big';
  } else if (rawSize === 'medium') {
    resolvedSize = 'Medium';
  } else {
    // Infer size from vehicle type and model
    resolvedSize = inferVehicleSize(vehicleType, vehicleModel);
  }

  const key = resolvedSize.toLowerCase() as 'small' | 'medium' | 'big';
  const tier = parsed.tiers?.[key];

  if (tier && tier.enabled !== false) {
    return {
      price: tier.price,
      duration_minutes: tier.duration_minutes,
      estimated_duration_minutes: tier.duration_minutes,
      vehicle_size: resolvedSize,
      resolved_size: resolvedSize,
    };
  }

  // Fallback to medium tier or base service values
  const fallbackDur =
    parsed.tiers?.medium?.duration_minutes ??
    Number(service.estimated_duration_minutes ?? 45);
  return {
    price: parsed.tiers?.medium?.price ?? Number(service.price ?? 200),
    duration_minutes: fallbackDur,
    estimated_duration_minutes: fallbackDur,
    vehicle_size: resolvedSize,
    resolved_size: resolvedSize,
  };
}
