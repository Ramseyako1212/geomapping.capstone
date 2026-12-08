import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { AddShopGalleryPhotoSchema } from '../validators/schemas';
import { createNotification } from './notifications';
import {
  enrichShopsWithGallery,
  GALLERY_TABLE_SETUP_HINT,
  isShopGalleryTableMissing,
} from '../utils/shop-gallery';
import { normalizePhilippinePhone } from '../utils/phone';
import {
  ensureShopBaysSynced,
  getBayStatusBoard,
  getAvailableBaysForWindow,
  getShopBaySettings,
} from '../utils/bay-scheduling';
import { computeShopIsOpen, getShopLocalDayAndTime, parseShopLocalDateTime, getShopQueueCapacity } from '../utils/shop-hours';
import {
  isOwnerShopLocationAllowed,
  OWNER_SHOP_GEOFENCE_ERROR,
} from '../utils/shop-geofence';
import { AuditService } from '../services/audit';
import { resolveCateredVehicles } from '../utils/map-public';
import {
  parseServiceCatalog,
  normalizeCompatibleServiceIds,
  serializeServiceCatalog,
} from '../utils/service-catalog';

const router = Router();

// ── Helper: resolve the owner's shop and its business chain ──
async function getOwnerShopData(user_id: string) {
  console.log(`[Diagnostic] Resolving shop for user_id: ${user_id}`);

  const { data: ownerProfile, error: ownerError } = await supabase
    .from('owner_profile')
    .select('owner_id, full_name, contact_number')
    .eq('user_id', user_id)
    .maybeSingle();

  if (ownerError) console.error(`[Diagnostic] owner_profile error:`, ownerError);
  if (!ownerProfile) {
    console.warn(`[Diagnostic] No owner_profile found for user_id: ${user_id}`);
    return null;
  }

  const { data: business, error: businessError } = await supabase
    .from('approved_business_records')
    .select('business_id')
    .eq('owner_id', ownerProfile.owner_id)
    .order('approval_date', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (businessError) console.error(`[Diagnostic] approved_business_records error:`, businessError);
  if (!business) {
    console.warn(`[Diagnostic] No approved business record found for owner_id: ${ownerProfile.owner_id}`);
    return null;
  }

  const { data: shop, error: shopError } = await supabase
    .from('shop_profiles')
    .select('*')
    .eq('business_id', business.business_id)
    .maybeSingle();

  if (shopError) console.error(`[Diagnostic] shop_profiles error:`, shopError);
  if (!shop) {
    console.warn(`[Diagnostic] No shop_profile found for business_id: ${business.business_id}`);
    return null;
  }

  console.log(`[Diagnostic] Success! Resolved Shop: ${shop.shop_name} (${shop.shop_id})`);
  return { ownerProfile, business, shop };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SHOP PROFILE
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop  — get the owner's complete shop profile
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      // Also fetch operating hours
      const { data: hours, error: hoursErr } = await supabase
        .from('operating_hours')
        .select('*')
        .eq('shop_id', ctx.shop.shop_id)
        .order('day_of_week', { ascending: true });

      if (hoursErr) throw hoursErr;

      // Fetch services
      const { data: services, error: servicesErr } = await supabase
        .from('services')
        .select('*')
        .eq('shop_id', ctx.shop.shop_id)
        .order('service_name', { ascending: true });

      if (servicesErr) throw servicesErr;

      const [enrichedShop] = await enrichShopsWithGallery([ctx.shop]);
      const hoursList = hours ?? [];
      const manualStatus = String((ctx.shop as any).manual_status || 'open').toLowerCase();
      const hoursOpen = computeShopIsOpen(hoursList);
      const isOpen = hoursOpen && manualStatus !== 'closed';
      const { dayOfWeek } = getShopLocalDayAndTime();
      const todayHours = hoursList.find((h: any) => Number(h.day_of_week) === dayOfWeek) ?? null;

      const parsedServices = (services ?? []).map(parseServiceCatalog);
      const cateredVehicles = resolveCateredVehicles(
        ctx.shop,
        parsedServices.map((s: any) => s.service_name),
      );

      res.json({
        owner: ctx.ownerProfile,
        shop: enrichedShop,
        operating_hours: hoursList,
        services: parsedServices,
        catered_vehicles: cateredVehicles,
        is_open: isOpen,
        manual_status: ['open', 'busy', 'closed'].includes(manualStatus) ? manualStatus : 'open',
        accepting_bookings: manualStatus !== 'busy',
        today_hours: todayHours,
      });
    } catch (error: any) {
      console.error('Get shop profile error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch shop profile' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PUT /api/owner/shop  — update shop profile details
// ───────────────────────────────────────────────────────────────────────────
router.put(
  '/',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const {
        shop_name,
        shop_description,
        shop_address,
        latitude,
        longitude,
        contact_number,
        queue_capacity,
        rules_description,
        shop_photo_url,
        catered_vehicles,
      } = req.body;

      const updates: any = { updated_at: new Date().toISOString() };

      if (shop_name !== undefined) updates.shop_name = shop_name.trim();
      if (shop_description !== undefined) updates.shop_description = shop_description?.trim() || null;
      if (shop_address !== undefined) updates.shop_address = shop_address.trim();
      if (shop_photo_url !== undefined) updates.shop_photo_url = shop_photo_url ? String(shop_photo_url).trim() : null;
      if (latitude !== undefined) updates.latitude = Number(latitude);
      if (longitude !== undefined) updates.longitude = Number(longitude);
      if (
        (latitude !== undefined || longitude !== undefined) &&
        !isOwnerShopLocationAllowed(
          Number(updates.latitude ?? ctx.shop.latitude),
          Number(updates.longitude ?? ctx.shop.longitude),
        )
      ) {
        return res.status(400).json({ error: OWNER_SHOP_GEOFENCE_ERROR });
      }
      if (contact_number !== undefined) {
        const normalized = normalizePhilippinePhone(String(contact_number));
        if (!normalized) {
          return res.status(400).json({
            error: 'Invalid contact number. Use 10-digit Philippine mobile (9XXXXXXXXX).',
          });
        }
        updates.contact_number = normalized;
      }
      if (queue_capacity !== undefined) updates.queue_capacity = queue_capacity === null ? null : Number(queue_capacity);
      if (catered_vehicles !== undefined && Array.isArray(catered_vehicles)) {
        let existingRulesObj: any = {};
        const rawRules = rules_description !== undefined ? rules_description : ctx.shop.rules_description;
        if (rawRules) {
          try {
            existingRulesObj = JSON.parse(rawRules);
          } catch {
            existingRulesObj = { text: rawRules };
          }
        }
        existingRulesObj.catered_vehicles = catered_vehicles;
        updates.rules_description = JSON.stringify(existingRulesObj);
      } else if (rules_description !== undefined) {
        updates.rules_description = rules_description?.trim() || null;
      }

      const { data, error } = await supabase
        .from('shop_profiles')
        .update(updates)
        .eq('shop_id', ctx.shop.shop_id)
        .select()
        .single();

      if (error) throw error;

      const changed_fields = Object.keys(updates).filter((k) => k !== 'updated_at');
      void AuditService.logActivity(req.user!.user_id, 'owner', 'SHOP_PROFILE_UPDATED', {
        targetId: ctx.shop.shop_id,
        targetType: 'shop_profiles',
        details: { shop_id: ctx.shop.shop_id, shop_name: data.shop_name, changed_fields },
      });

      res.json({
        success: true,
        shop: data,
        catered_vehicles: resolveCateredVehicles(data),
      });
    } catch (error: any) {
      console.error('Update shop profile error:', error);
      res.status(500).json({ error: error.message || 'Failed to update shop profile' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
//  OPERATING HOURS
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/hours  — get operating hours
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/hours',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { data, error } = await supabase
        .from('operating_hours')
        .select('*')
        .eq('shop_id', ctx.shop.shop_id)
        .order('day_of_week', { ascending: true });

      if (error) throw error;

      res.json({ shop_id: ctx.shop.shop_id, operating_hours: data ?? [] });
    } catch (error: any) {
      console.error('Get operating hours error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch operating hours' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PUT /api/owner/shop/hours  — set / replace all operating hours (bulk)
// Expects: { hours: [{ day_of_week, opening_time, closing_time, is_closed }, ...] }
// ───────────────────────────────────────────────────────────────────────────
router.put(
  '/hours',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { hours } = req.body;

      if (!Array.isArray(hours)) {
        return res.status(400).json({ error: 'hours must be an array' });
      }

      // Validate each entry
      for (const h of hours) {
        if (h.day_of_week === undefined || h.day_of_week < 0 || h.day_of_week > 6) {
          return res.status(400).json({ error: 'Each entry needs day_of_week (0-6)' });
        }
        if (!h.is_closed && (!h.opening_time || !h.closing_time)) {
          return res.status(400).json({
            error: `Day ${h.day_of_week}: opening_time and closing_time required when not closed`,
          });
        }
      }

      // Atomic upsert keyed on the existing UNIQUE(shop_id, day_of_week)
      // constraint. Replaces the older delete-then-insert pattern, which
      // could orphan a shop with zero hours if the second call failed and
      // would briefly show the shop as "Closed" on the customer map.
      const rows = hours.map((h: any) => ({
        shop_id: ctx.shop.shop_id,
        day_of_week: h.day_of_week,
        opening_time: h.opening_time || '00:00',
        closing_time: h.closing_time || '00:00',
        is_closed: Boolean(h.is_closed),
      }));

      const { data, error } = await supabase
        .from('operating_hours')
        .upsert(rows, { onConflict: 'shop_id,day_of_week' })
        .select();

      if (error) throw error;

      // Bump the shop's `updated_at` so the customer map's next poll sees a
      // fresh `is_open` calculation without waiting for any other write.
      await supabase
        .from('shop_profiles')
        .update({ updated_at: new Date().toISOString() })
        .eq('shop_id', ctx.shop.shop_id);

      void AuditService.logActivity(req.user!.user_id, 'owner', 'SHOP_HOURS_UPDATED', {
        targetId: ctx.shop.shop_id,
        targetType: 'shop_profiles',
        details: { shop_id: ctx.shop.shop_id, days_set: hours.length },
      });

      res.json({ success: true, operating_hours: data });
    } catch (error: any) {
      console.error('Set operating hours error:', error);
      res.status(500).json({ error: error.message || 'Failed to set operating hours' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
//  SERVICES (owned by shop)
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/services  — list services
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/services',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { data, error } = await supabase
        .from('services')
        .select('*')
        .eq('shop_id', ctx.shop.shop_id)
        .order('service_name', { ascending: true });

      if (error) throw error;

      res.json({
        shop_id: ctx.shop.shop_id,
        services: (data ?? []).map(parseServiceCatalog),
      });
    } catch (error: any) {
      console.error('Get services error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch services' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// POST /api/owner/shop/services  — add a new service
// ───────────────────────────────────────────────────────────────────────────
async function validateAddonPackages(shopId: string, packageIds: string[], ownId?: string) {
  if (!packageIds.length || (ownId && packageIds.includes(ownId))) return false;
  const { data, error } = await supabase.from('services')
    .select('service_id, service_description')
    .eq('shop_id', shopId)
    .eq('is_active', true)
    .in('service_id', packageIds);
  if (error) throw error;
  return data?.length === packageIds.length &&
    data.every((service) => parseServiceCatalog(service).service_kind === 'main');
}

router.post(
  '/services',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const {
        service_name,
        service_description,
        description,
        inclusions,
        tiers,
        size_pricing,
        price_small,
        price_medium,
        price_big,
        duration_small,
        duration_medium,
        duration_big,
        price,
        estimated_duration_minutes,
        reward_points,
      } = req.body;

      if (!service_name) {
        return res.status(400).json({ error: 'service_name is required' });
      }

      const effectiveMediumPrice = price_medium ?? price;
      if (effectiveMediumPrice === undefined && price === undefined && price_small === undefined && price_big === undefined) {
        return res.status(400).json({ error: 'Service price is required' });
      }

      const serviceKind = req.body.service_kind ?? 'main';
      const packageIds = normalizeCompatibleServiceIds(req.body.compatible_service_ids);
      if (serviceKind !== 'main' && serviceKind !== 'addon') {
        return res.status(400).json({ error: 'Invalid service type' });
      }
      if (serviceKind === 'addon' && !(await validateAddonPackages(ctx.shop.shop_id, packageIds))) {
        return res.status(400).json({ error: 'Select active main services from your shop for this add-on' });
      }

      const catalog = serializeServiceCatalog({
        service_kind: serviceKind,
        compatible_service_ids: packageIds,
        description: description || service_description,
        inclusions,
        tiers: tiers || size_pricing,
        price_small,
        price_medium: effectiveMediumPrice,
        price_big,
        duration_small,
        duration_medium: duration_medium ?? estimated_duration_minutes,
        duration_big,
        base_price: price ? Number(price) : undefined,
        base_duration: estimated_duration_minutes ? Number(estimated_duration_minutes) : undefined,
      });

      const { data, error } = await supabase
        .from('services')
        .insert({
          shop_id: ctx.shop.shop_id,
          service_name: service_name.trim(),
          service_description: catalog.serialized,
          price: catalog.base_price,
          estimated_duration_minutes: catalog.base_duration,
          reward_points: reward_points ? Number(reward_points) : 10,
          is_active: true,
        })
        .select()
        .single();

      if (error) throw error;

      void AuditService.logActivity(req.user!.user_id, 'owner', 'SERVICE_ADDED', {
        targetId: data.service_id,
        targetType: 'services',
        details: { shop_id: ctx.shop.shop_id, service_name: data.service_name, price: data.price },
      });

      res.status(201).json({ success: true, service: parseServiceCatalog(data) });
    } catch (error: any) {
      console.error('Create service error:', error);
      res.status(500).json({ error: error.message || 'Failed to create service' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PUT /api/owner/shop/services/:service_id  — update a service
// ───────────────────────────────────────────────────────────────────────────
router.put(
  '/services/:service_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { service_id } = req.params;
      const {
        service_name,
        service_description,
        description,
        inclusions,
        tiers,
        size_pricing,
        price_small,
        price_medium,
        price_big,
        duration_small,
        duration_medium,
        duration_big,
        price,
        estimated_duration_minutes,
        reward_points,
        is_active,
      } = req.body;

      const { data: existingService } = await supabase
        .from('services')
        .select('*')
        .eq('service_id', service_id)
        .eq('shop_id', ctx.shop.shop_id)
        .maybeSingle();

      if (!existingService) return res.status(404).json({ error: 'Service not found' });

      const parsedExisting = parseServiceCatalog(existingService);
      const serviceKind = req.body.service_kind ?? parsedExisting.service_kind;
      const packageIds = normalizeCompatibleServiceIds(
        req.body.compatible_service_ids ?? parsedExisting.compatible_service_ids
      );
      if (serviceKind !== 'main' && serviceKind !== 'addon') {
        return res.status(400).json({ error: 'Invalid service type' });
      }
      if (serviceKind === 'addon' && is_active !== false && (
        req.body.service_kind !== undefined ||
        req.body.compatible_service_ids !== undefined || is_active === true
      ) && !(await validateAddonPackages(ctx.shop.shop_id, packageIds, String(service_id)))) {
        return res.status(400).json({ error: 'Select active main services from your shop for this add-on' });
      }
      const updates: any = {};

      if (service_name !== undefined) updates.service_name = service_name.trim();
      if (reward_points !== undefined) updates.reward_points = Number(reward_points);
      if (is_active !== undefined) updates.is_active = Boolean(is_active);

      const hasCatalogFields =
        req.body.service_kind !== undefined ||
        req.body.compatible_service_ids !== undefined ||
        description !== undefined ||
        service_description !== undefined ||
        inclusions !== undefined ||
        tiers !== undefined ||
        size_pricing !== undefined ||
        price_small !== undefined ||
        price_medium !== undefined ||
        price_big !== undefined ||
        duration_small !== undefined ||
        duration_medium !== undefined ||
        duration_big !== undefined ||
        price !== undefined ||
        estimated_duration_minutes !== undefined;

      if (hasCatalogFields) {
        const mergedInclusions = inclusions !== undefined ? inclusions : parsedExisting.inclusions;
        const mergedDesc = description !== undefined
          ? description
          : (service_description !== undefined ? service_description : parsedExisting.description);

        const catalog = serializeServiceCatalog({
          service_kind: serviceKind,
          compatible_service_ids: packageIds,
          description: mergedDesc,
          inclusions: mergedInclusions,
          tiers: tiers || size_pricing || parsedExisting.tiers,
          price_small: price_small ?? parsedExisting.price_small,
          price_medium: price_medium ?? (price !== undefined ? Number(price) : parsedExisting.price_medium),
          price_big: price_big ?? parsedExisting.price_big,
          duration_small: duration_small ?? parsedExisting.duration_small,
          duration_medium: duration_medium ?? (estimated_duration_minutes !== undefined ? Number(estimated_duration_minutes) : parsedExisting.duration_medium),
          duration_big: duration_big ?? parsedExisting.duration_big,
        });

        updates.service_description = catalog.serialized;
        updates.price = catalog.base_price;
        updates.estimated_duration_minutes = catalog.base_duration;
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      const { data, error } = await supabase
        .from('services')
        .update(updates)
        .eq('service_id', service_id)
        .eq('shop_id', ctx.shop.shop_id)
        .select()
        .single();

      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Service not found' });

      void AuditService.logActivity(req.user!.user_id, 'owner', 'SERVICE_UPDATED', {
        targetId: service_id as string,
        targetType: 'services',
        details: {
          shop_id: ctx.shop.shop_id,
          service_name: data.service_name,
          changed_fields: Object.keys(updates),
        },
      });

      res.json({ success: true, service: parseServiceCatalog(data) });
    } catch (error: any) {
      console.error('Update service error:', error);
      res.status(500).json({ error: error.message || 'Failed to update service' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// DELETE /api/owner/shop/services/:service_id  — delete a service
// ───────────────────────────────────────────────────────────────────────────
router.delete(
  '/services/:service_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { service_id } = req.params;

      // Check for active appointments using this service (primary or add-on in notes)
      const [{ count: activePrimaryCount }, { count: activeAddonCount }] = await Promise.all([
        supabase
          .from('appointments')
          .select('appointment_id', { count: 'exact', head: true })
          .eq('service_id', service_id)
          .eq('shop_id', ctx.shop.shop_id)
          .in('status', ['booked', 'confirmed', 'in_progress']),
        supabase
          .from('appointments')
          .select('appointment_id', { count: 'exact', head: true })
          .eq('shop_id', ctx.shop.shop_id)
          .in('status', ['booked', 'confirmed', 'in_progress'])
          .ilike('notes', `%${service_id}%`),
      ]);

      if ((activePrimaryCount && activePrimaryCount > 0) || (activeAddonCount && activeAddonCount > 0)) {
        return res.status(409).json({
          error: 'Cannot delete service with active appointments. Deactivate instead.',
        });
      }

      // First, try a hard delete
      const { error: deleteError } = await supabase
        .from('services')
        .delete()
        .eq('service_id', service_id)
        .eq('shop_id', ctx.shop.shop_id);

      if (!deleteError) {
        void AuditService.logActivity(req.user!.user_id, 'owner', 'SERVICE_DELETED', {
          targetId: service_id as string,
          targetType: 'services',
          details: { shop_id: ctx.shop.shop_id, method: 'hard_delete' },
          severity: 'warning',
        });
        return res.json({ success: true, message: 'Service permanently deleted' });
      }

      // If hard delete fails (usually FK constraint), fall back to soft delete
      const { data, error: updateError } = await supabase
        .from('services')
        .update({ is_active: false })
        .eq('service_id', service_id)
        .eq('shop_id', ctx.shop.shop_id)
        .select()
        .single();

      if (updateError) throw updateError;
      if (!data) return res.status(404).json({ error: 'Service not found' });

      void AuditService.logActivity(req.user!.user_id, 'owner', 'SERVICE_DELETED', {
        targetId: service_id as string,
        targetType: 'services',
        details: { shop_id: ctx.shop.shop_id, method: 'deactivated', service_name: data.service_name },
        severity: 'warning',
      });

      res.json({ success: true, message: 'Service deactivated (has historical records)', service: data });
    } catch (error: any) {
      console.error('Delete service error:', error);
      res.status(500).json({ error: error.message || 'Failed to delete service' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
//  SHOP SETTINGS (reward points configuration)
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/settings  — get shop settings (reward config, capacity, rules)
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/settings',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const manualStatus = String((ctx.shop as any).manual_status || 'open').toLowerCase();
      let displayRules = ctx.shop.rules_description || '';
      if (displayRules && displayRules.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(displayRules);
          if (parsed && typeof parsed === 'object') {
            displayRules = typeof parsed.text === 'string' ? parsed.text : '';
          }
        } catch {
          // Plain text rules_description
        }
      }
      const settings = {
        shop_id: ctx.shop.shop_id,
        shop_name: ctx.shop.shop_name,
        queue_capacity: getShopQueueCapacity(ctx.shop),
        washing_bays: ctx.shop.washing_bays ?? 1,
        bay_buffer_minutes: ctx.shop.bay_buffer_minutes ?? 5,
        rules_description: displayRules,
        grants_reward_points: ctx.shop.grants_reward_points,
        accepts_point_redemption: ctx.shop.accepts_point_redemption,
        min_points_for_redemption: ctx.shop.min_points_for_redemption,
        reward_type: ctx.shop.reward_type ?? 'points',
        reward_value: ctx.shop.reward_value ?? 10,
        manual_status: ['open', 'busy', 'closed'].includes(manualStatus) ? manualStatus : 'open',
        accepting_bookings: manualStatus !== 'busy',
      };

      res.json({ settings });
    } catch (error: any) {
      console.error('Get settings error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch settings' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PUT /api/owner/shop/settings  — update shop settings
// ───────────────────────────────────────────────────────────────────────────
router.put(
  '/settings',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const {
        queue_capacity,
        washing_bays,
        bay_buffer_minutes,
        rules_description,
        grants_reward_points,
        accepts_point_redemption,
        min_points_for_redemption,
        reward_type,
        reward_value,
        manual_status,
      } = req.body;

      const updates: any = { updated_at: new Date().toISOString() };

      if (manual_status !== undefined) {
        const status = String(manual_status).toLowerCase();
        if (!['open', 'busy', 'closed'].includes(status)) {
          return res.status(400).json({ error: 'manual_status must be open, busy, or closed' });
        }
        updates.manual_status = status;
      }

      if (queue_capacity !== undefined) {
        updates.queue_capacity = queue_capacity === null ? null : Number(queue_capacity);
      }
      if (washing_bays !== undefined) {
        const bays = Number(washing_bays);
        if (bays < 1) return res.status(400).json({ error: 'washing_bays must be at least 1' });
        if (bays > 20) return res.status(400).json({ error: 'washing_bays cannot exceed 20' });
        updates.washing_bays = bays;
      }
      if (bay_buffer_minutes !== undefined) {
        const buffer = Number(bay_buffer_minutes);
        if (!Number.isFinite(buffer) || buffer < 0 || buffer > 60) {
          return res.status(400).json({ error: 'bay_buffer_minutes must be between 0 and 60' });
        }
        updates.bay_buffer_minutes = buffer;
      }
      if (rules_description !== undefined) {
        const cleanedText = typeof rules_description === 'string' ? rules_description.trim() : '';
        const existingRaw = ctx.shop.rules_description;
        let preservedObj: Record<string, any> | null = null;
        if (existingRaw && existingRaw.trim().startsWith('{')) {
          try {
            const parsed = JSON.parse(existingRaw);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              preservedObj = parsed;
            }
          } catch {
            preservedObj = null;
          }
        }
        if (preservedObj && preservedObj.catered_vehicles !== undefined) {
          preservedObj.text = cleanedText;
          updates.rules_description = JSON.stringify(preservedObj);
        } else {
          updates.rules_description = cleanedText || null;
        }
      }
      if (grants_reward_points !== undefined) {
        updates.grants_reward_points = Boolean(grants_reward_points);
      }
      if (accepts_point_redemption !== undefined) {
        updates.accepts_point_redemption = Boolean(accepts_point_redemption);
      }
      if (min_points_for_redemption !== undefined) {
        const minPts = Number(min_points_for_redemption);
        if (minPts < 0) return res.status(400).json({ error: 'min_points_for_redemption cannot be negative' });
        updates.min_points_for_redemption = minPts;
      }
      if (reward_type !== undefined) {
        if (!['points', 'percent'].includes(reward_type)) {
          return res.status(400).json({ error: 'reward_type must be points or percent' });
        }
        updates.reward_type = reward_type;
      }
      if (reward_value !== undefined) {
        updates.reward_value = Number(reward_value);
      }

      const { data, error } = await supabase
        .from('shop_profiles')
        .update(updates)
        .eq('shop_id', ctx.shop.shop_id)
        .select()
        .single();

      if (error) throw error;

      const finalBays = data.washing_bays ?? ctx.shop.washing_bays ?? 1;
      await ensureShopBaysSynced(supabase, ctx.shop.shop_id, finalBays);

      const changed_fields = Object.keys(updates).filter((k) => k !== 'updated_at');
      void AuditService.logActivity(req.user!.user_id, 'owner', 'SHOP_SETTINGS_UPDATED', {
        targetId: ctx.shop.shop_id,
        targetType: 'shop_profiles',
        details: { shop_id: ctx.shop.shop_id, changed_fields },
      });

      res.json({ success: true, settings: data });
    } catch (error: any) {
      console.error('Update settings error:', error);
      res.status(500).json({ error: error.message || 'Failed to update settings' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/bays/status — live bay occupancy board
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/bays/status',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const board = await getBayStatusBoard(supabase, ctx.shop.shop_id);
      res.json({ shop_id: ctx.shop.shop_id, ...board });
    } catch (error: any) {
      console.error('Bay status error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch bay status' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/bays/availability — free bays for a time window
// Query: ?start=ISO&duration_minutes=60&service_id=...
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/bays/availability',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const startRaw = String(req.query.start ?? '');
      const durationRaw = Number(req.query.duration_minutes ?? 60);
      const serviceId = req.query.service_id as string | undefined;

      if (!startRaw) {
        return res.status(400).json({ error: 'start query parameter is required (ISO datetime)' });
      }

      let duration = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 60;
      if (serviceId) {
        const { data: svc } = await supabase
          .from('services')
          .select('estimated_duration_minutes')
          .eq('service_id', serviceId)
          .eq('shop_id', ctx.shop.shop_id)
          .maybeSingle();
        if (svc?.estimated_duration_minutes) {
          duration = svc.estimated_duration_minutes;
        }
      }

      const start = parseShopLocalDateTime(startRaw);
      if (Number.isNaN(start.getTime())) {
        return res.status(400).json({ error: 'Invalid start datetime' });
      }

      const bays = await getAvailableBaysForWindow(supabase, ctx.shop.shop_id, start, duration);
      res.json({
        shop_id: ctx.shop.shop_id,
        start: start.toISOString(),
        duration_minutes: duration,
        bays,
      });
    } catch (error: any) {
      console.error('Bay availability error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch bay availability' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
//  ANNOUNCEMENTS (shop-level)
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/announcements  — get shop announcements
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/announcements',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .eq('shop_id', ctx.shop.shop_id)
        .order('publish_date', { ascending: false });

      if (error) throw error;

      res.json({ shop_id: ctx.shop.shop_id, announcements: data ?? [] });
    } catch (error: any) {
      console.error('Get announcements error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch announcements' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// POST /api/owner/shop/announcements  — create an announcement
// ───────────────────────────────────────────────────────────────────────────
router.post(
  '/announcements',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { title, body, visibility, expiry_date } = req.body;

      if (!title || !body) {
        return res.status(400).json({ error: 'title and body are required' });
      }

      const validVisibility = ['public', 'registered_customers_only', 'staff_only'];
      if (visibility && !validVisibility.includes(visibility)) {
        return res.status(400).json({ error: `visibility must be one of: ${validVisibility.join(', ')}` });
      }

      const { data, error } = await supabase
        .from('announcements')
        .insert({
          author_id: req.user!.user_id,
          author_type: 'owner',
          shop_id: ctx.shop.shop_id,
          title: title.trim(),
          body: body.trim(),
          visibility: visibility || 'public',
          expiry_date: expiry_date || null,
          is_active: true,
        })
        .select()
        .single();

      if (error) throw error;

      // ── Notify Customers ──
      if (visibility === 'public' || visibility === 'registered_customers_only') {
        // Fetch all customers who have booked at this shop
        const { data: customers } = await supabase
          .from('appointments')
          .select('customer_profile(user_id)')
          .eq('shop_id', ctx.shop.shop_id);

        if (customers) {
          const userIds = [...new Set(customers.map((c: any) => c.customer_profile?.user_id).filter(Boolean))];
          for (const uid of userIds) {
            await createNotification(
              uid as string,
              'Shop announcement',
              `${ctx.shop.shop_name}: ${title}. ${body}`.trim(),
              'announcement',
              'customer'
            );
          }
        }
      }

      void AuditService.logActivity(req.user!.user_id, 'owner', 'SHOP_ANNOUNCEMENT_POSTED', {
        targetId: data?.announcement_id,
        targetType: 'announcements',
        details: { shop_id: ctx.shop.shop_id, title: data?.title, visibility: data?.visibility },
      });

      res.status(201).json({ success: true, announcement: data });

    } catch (error: any) {
      console.error('Create announcement error:', error);
      res.status(500).json({ error: error.message || 'Failed to create announcement' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PUT /api/owner/shop/announcements/:announcement_id  — update an announcement
// ───────────────────────────────────────────────────────────────────────────
router.put(
  '/announcements/:announcement_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { announcement_id } = req.params;
      const { title, body, visibility, expiry_date, is_active } = req.body;

      const updates: any = {};
      if (title !== undefined) updates.title = title.trim();
      if (body !== undefined) updates.body = body.trim();
      if (visibility !== undefined) updates.visibility = visibility;
      if (expiry_date !== undefined) updates.expiry_date = expiry_date;
      if (is_active !== undefined) updates.is_active = Boolean(is_active);

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      const { data, error } = await supabase
        .from('announcements')
        .update(updates)
        .eq('announcement_id', announcement_id)
        .eq('shop_id', ctx.shop.shop_id)
        .select()
        .single();

      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Announcement not found' });

      res.json({ success: true, announcement: data });
    } catch (error: any) {
      console.error('Update announcement error:', error);
      res.status(500).json({ error: error.message || 'Failed to update announcement' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// DELETE /api/owner/shop/announcements/:announcement_id
// ───────────────────────────────────────────────────────────────────────────
router.delete(
  '/announcements/:announcement_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const { announcement_id } = req.params;

      const { error } = await supabase
        .from('announcements')
        .delete()
        .eq('announcement_id', announcement_id)
        .eq('shop_id', ctx.shop.shop_id);

      if (error) throw error;

      res.json({ success: true, message: 'Announcement deleted' });
    } catch (error: any) {
      console.error('Delete announcement error:', error);
      res.status(500).json({ error: error.message || 'Failed to delete announcement' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
//  DASHBOARD STATISTICS
// ═══════════════════════════════════════════════════════════════════════════

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/dashboard-stats
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/dashboard-stats',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const shop_id = ctx.shop.shop_id;

      // 1. Employee Productivity Summary
      const { data: topStaff } = await supabase
        .from('employees')
        .select('employee_id, full_name, position, productivity_score')
        .eq('shop_id', shop_id)
        .eq('is_active', true)
        .order('productivity_score', { ascending: false })
        .limit(5);

      // 2. Points Activity Tracking (Last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const { data: pointStats } = await supabase
        .from('point_transactions')
        .select('transaction_type, point_amount')
        .eq('shop_id', shop_id)
        .gte('transaction_date', thirtyDaysAgo.toISOString());

      const pointsGranted = (pointStats ?? [])
        .filter(t => t.transaction_type === 'earned')
        .reduce((sum, t) => sum + t.point_amount, 0);

      const pointsRedeemed = (pointStats ?? [])
        .filter(t => t.transaction_type === 'redeemed')
        .reduce((sum, t) => sum + t.point_amount, 0);

      // 3. Revenue Summary (Last 30 days) — actual collected (final_amount_paid),
      // with fallback to served queue service prices when no service_record exists.
      const { data: records } = await supabase
        .from('service_records')
        .select('queue_id, final_amount_paid, original_price')
        .eq('shop_id', shop_id)
        .eq('final_status', 'completed')
        .gte('service_end_time', thirtyDaysAgo.toISOString());

      const recordedQueueIds = new Set<string>();
      let totalRevenue = (records ?? []).reduce((sum, r) => {
        if (r.queue_id) recordedQueueIds.add(r.queue_id as string);
        const paid = Number(r.final_amount_paid);
        if (Number.isFinite(paid) && paid >= 0) return sum + paid;
        const orig = Number(r.original_price);
        if (Number.isFinite(orig) && orig >= 0) return sum + orig;
        return sum;
      }, 0);

      const addServedQueueRevenue = async (
        rows: Array<{
          queue_id: string;
          appointments?: { services?: { price?: unknown } | null } | null;
          walk_ins?: { services?: { price?: unknown } | null } | null;
        }> | null
      ) => {
        for (const row of rows ?? []) {
          if (recordedQueueIds.has(row.queue_id)) continue;
          recordedQueueIds.add(row.queue_id);
          const price =
            Number((row as any).appointments?.services?.price) ||
            Number((row as any).walk_ins?.services?.price) ||
            0;
          if (price > 0) totalRevenue += price;
        }
      };

      const servedSelect = `
        queue_id,
        appointments ( services ( price ) ),
        walk_ins ( services ( price ) )
      `;

      const { data: servedWithLeft } = await supabase
        .from('queue')
        .select(servedSelect)
        .eq('shop_id', shop_id)
        .eq('queue_status', 'served')
        .gte('left_queue_at', thirtyDaysAgo.toISOString());

      await addServedQueueRevenue(servedWithLeft as any);

      const { data: servedLegacy } = await supabase
        .from('queue')
        .select(servedSelect)
        .eq('shop_id', shop_id)
        .eq('queue_status', 'served')
        .is('left_queue_at', null)
        .gte('joined_at', thirtyDaysAgo.toISOString());

      await addServedQueueRevenue(servedLegacy as any);

      totalRevenue = Math.round(totalRevenue * 100) / 100;

      // 4. Pending Bookings Count (booked but not yet confirmed)
      const { count: pendingCount } = await supabase
        .from('appointments')
        .select('appointment_id', { count: 'exact', head: true })
        .eq('shop_id', shop_id)
        .eq('status', 'booked');

      // 5. Weekly Activity (Completed washes per day for the last 7 days)
      // Use served queue entries — same source as served_today — not service_records
      // (records are skipped when no employee is assigned).
      const WEEKLY_TZ = 'Asia/Manila';
      const manilaDateKey = (d: Date) =>
        new Intl.DateTimeFormat('en-CA', { timeZone: WEEKLY_TZ }).format(d);

      const weeklyActivity = [0, 0, 0, 0, 0, 0, 0];
      const now = new Date();
      const dayKeys: string[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(now);
        d.setDate(d.getDate() - (6 - i));
        dayKeys.push(manilaDateKey(d));
      }

      const rangeStart = new Date(now);
      rangeStart.setDate(rangeStart.getDate() - 6);
      rangeStart.setHours(0, 0, 0, 0);
      const rangeEnd = new Date(now);
      rangeEnd.setHours(23, 59, 59, 999);

      const { data: servedQueue } = await supabase
        .from('queue')
        .select('left_queue_at, joined_at')
        .eq('shop_id', shop_id)
        .eq('queue_status', 'served')
        .gte('left_queue_at', rangeStart.toISOString())
        .lte('left_queue_at', rangeEnd.toISOString());

      (servedQueue ?? []).forEach((row) => {
        const ts = row.left_queue_at ?? row.joined_at;
        if (!ts) return;
        const idx = dayKeys.indexOf(manilaDateKey(new Date(ts)));
        if (idx >= 0) weeklyActivity[idx]++;
      });

      // Fallback for legacy rows served before left_queue_at was stamped
      const { data: legacyServed } = await supabase
        .from('queue')
        .select('joined_at')
        .eq('shop_id', shop_id)
        .eq('queue_status', 'served')
        .is('left_queue_at', null)
        .gte('joined_at', rangeStart.toISOString())
        .lte('joined_at', rangeEnd.toISOString());

      (legacyServed ?? []).forEach((row) => {
        if (!row.joined_at) return;
        const idx = dayKeys.indexOf(manilaDateKey(new Date(row.joined_at)));
        if (idx >= 0) weeklyActivity[idx]++;
      });

      res.json({
        productivity_summary: topStaff ?? [],
        points_tracking: {
          granted_30d: pointsGranted,
          redeemed_30d: pointsRedeemed,
        },
        revenue_30d: totalRevenue,
        pending_bookings_count: pendingCount ?? 0,
        weekly_activity: weeklyActivity,
        period: 'Last 30 Days'
      });
    } catch (error: any) {
      console.error('Get dashboard stats error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch dashboard stats' });
    }
  }
);

const GALLERY_MAX_PHOTOS = 12;

// ───────────────────────────────────────────────────────────────────────────
// GET /api/owner/shop/gallery-photos
// ───────────────────────────────────────────────────────────────────────────
router.get(
  '/gallery-photos',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const shopId = ctx.shop.shop_id;
      const { data, error } = await supabase
        .from('shop_gallery_photos')
        .select('photo_id, photo_url, created_at')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false });

      if (error) {
        if (isShopGalleryTableMissing(error)) {
          return res.status(503).json({
            error: 'Shop gallery is not set up yet.',
            setup_hint: GALLERY_TABLE_SETUP_HINT,
            photos: [],
            photo_urls: ctx.shop.shop_photo_url ? [ctx.shop.shop_photo_url] : [],
          });
        }
        throw error;
      }

      const [enriched] = await enrichShopsWithGallery([
        { shop_id: shopId, shop_photo_url: ctx.shop.shop_photo_url },
      ]);

      res.json({
        photos: data ?? [],
        photo_urls: enriched.photo_urls ?? [],
        shop_photo_url: ctx.shop.shop_photo_url || null,
        max_photos: GALLERY_MAX_PHOTOS,
      });
    } catch (error: any) {
      console.error('Owner list gallery photos error:', error);
      res.status(500).json({ error: error.message || 'Failed to list gallery photos' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// POST /api/owner/shop/gallery-photos — owner adds photos shown on the customer map
// ───────────────────────────────────────────────────────────────────────────
router.post(
  '/gallery-photos',
  authMiddleware,
  roleMiddleware(['owner']),
  validateRequest(AddShopGalleryPhotoSchema),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const shopId = ctx.shop.shop_id;
      const { photo_url } = req.body;

      const { count, error: countErr } = await supabase
        .from('shop_gallery_photos')
        .select('photo_id', { count: 'exact', head: true })
        .eq('shop_id', shopId);

      if (countErr) {
        if (isShopGalleryTableMissing(countErr)) {
          return res.status(503).json({
            error: 'Shop gallery table is missing.',
            setup_hint: GALLERY_TABLE_SETUP_HINT,
          });
        }
        throw countErr;
      }

      if ((count ?? 0) >= GALLERY_MAX_PHOTOS) {
        return res.status(429).json({
          error: `Gallery limit reached (${GALLERY_MAX_PHOTOS} photos). Remove a photo first.`,
        });
      }

      const { data, error } = await supabase
        .from('shop_gallery_photos')
        .insert({
          shop_id: shopId,
          customer_id: null,
          photo_url,
        })
        .select('photo_id, photo_url, created_at')
        .single();

      if (error) {
        if (isShopGalleryTableMissing(error)) {
          return res.status(503).json({
            error: 'Shop gallery table is missing.',
            setup_hint: GALLERY_TABLE_SETUP_HINT,
          });
        }
        throw error;
      }

      await supabase
        .from('shop_profiles')
        .update({ updated_at: new Date().toISOString() })
        .eq('shop_id', shopId);

      const [enriched] = await enrichShopsWithGallery([
        { shop_id: shopId, shop_photo_url: ctx.shop.shop_photo_url },
      ]);

      res.status(201).json({
        success: true,
        photo: data,
        photo_urls: enriched.photo_urls ?? [],
      });
    } catch (error: any) {
      console.error('Owner add gallery photo error:', error);
      if (isShopGalleryTableMissing(error)) {
        return res.status(503).json({
          error: 'Shop gallery table is missing.',
          setup_hint: GALLERY_TABLE_SETUP_HINT,
        });
      }
      res.status(500).json({ error: error.message || 'Failed to add photo' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// PUT /api/owner/shop/gallery-photos/:photo_id — replace photo URL (owner swap image)
// ───────────────────────────────────────────────────────────────────────────
router.put(
  '/gallery-photos/:photo_id',
  authMiddleware,
  roleMiddleware(['owner']),
  validateRequest(AddShopGalleryPhotoSchema),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const shopId = ctx.shop.shop_id;
      const { photo_id } = req.params;
      const { photo_url } = req.body;

      const { data, error } = await supabase
        .from('shop_gallery_photos')
        .update({ photo_url })
        .eq('photo_id', photo_id)
        .eq('shop_id', shopId)
        .select('photo_id, photo_url, created_at')
        .maybeSingle();

      if (error) {
        if (isShopGalleryTableMissing(error)) {
          return res.status(503).json({
            error: 'Shop gallery table is missing.',
            setup_hint: GALLERY_TABLE_SETUP_HINT,
          });
        }
        throw error;
      }

      if (!data) {
        return res.status(404).json({ error: 'Gallery photo not found' });
      }

      await supabase
        .from('shop_profiles')
        .update({ updated_at: new Date().toISOString() })
        .eq('shop_id', shopId);

      const [enriched] = await enrichShopsWithGallery([
        { shop_id: shopId, shop_photo_url: ctx.shop.shop_photo_url },
      ]);

      res.json({
        success: true,
        photo: data,
        photo_urls: enriched.photo_urls ?? [],
      });
    } catch (error: any) {
      console.error('Owner update gallery photo error:', error);
      res.status(500).json({ error: error.message || 'Failed to update gallery photo' });
    }
  }
);

// ───────────────────────────────────────────────────────────────────────────
// DELETE /api/owner/shop/gallery-photos/:photo_id
// ───────────────────────────────────────────────────────────────────────────
router.delete(
  '/gallery-photos/:photo_id',
  authMiddleware,
  roleMiddleware(['owner']),
  async (req: Request, res: Response) => {
    try {
      const ctx = await getOwnerShopData(req.user!.user_id);
      if (!ctx) return res.status(404).json({ error: 'No approved shop found' });

      const shopId = ctx.shop.shop_id;
      const { photo_id } = req.params;

      const { error } = await supabase
        .from('shop_gallery_photos')
        .delete()
        .eq('photo_id', photo_id)
        .eq('shop_id', shopId);

      if (error) {
        if (isShopGalleryTableMissing(error)) {
          return res.status(503).json({
            error: 'Shop gallery table is missing.',
            setup_hint: GALLERY_TABLE_SETUP_HINT,
          });
        }
        throw error;
      }

      await supabase
        .from('shop_profiles')
        .update({ updated_at: new Date().toISOString() })
        .eq('shop_id', shopId);

      const [enriched] = await enrichShopsWithGallery([
        { shop_id: shopId, shop_photo_url: ctx.shop.shop_photo_url },
      ]);

      res.json({
        success: true,
        photo_urls: enriched.photo_urls ?? [],
      });
    } catch (error: any) {
      console.error('Owner delete gallery photo error:', error);
      res.status(500).json({ error: error.message || 'Failed to delete photo' });
    }
  }
);

export default router;

