"use client";

import {
  Navigation,
  Droplets,
  Coins,
  MapPin,
  Search,
  Layers,
  Plus,
  Minus,
  LocateFixed,
  Car,
  RefreshCw,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import "leaflet/dist/leaflet.css";

import { useAuth } from "@/contexts/AuthContext";
import MapPlaceDetailPanel, {
  type PlaceDetailField,
  type SelectedPlace,
} from "@/components/MapPlaceDetailPanel";
import { attachMapPopup, buildMapPopupHtmlFromPlace } from "@/lib/map-leaflet-popup";
import { STREET_TILE_ATTRIBUTION, STREET_TILE_SUBDOMAINS, STREET_TILE_URL } from "@/lib/map-tiles";
import { apiFetch } from "@/lib/api";
import {
  ADMIN_BACKGROUND_POLL_MS,
  useVisibilityAwarePoll,
} from "@/lib/useVisibilityAwarePoll";
import { getOwnerShopZoneName } from "@/lib/shop-geofence";

const DETAIL_PANEL_W = 400;

const PIN_RED = "#DC2626";
const PIN_BLUE = "#0284C7";
const PIN_AMBER = "#D97706";

const teardropSvg = (fill: string) => `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 40" width="28" height="40" style="display:block;position:relative;z-index:1">
    <path d="M14 38 C5.5 27.5 2 21.5 2 14 A12 12 0 0 1 26 14 C26 21.5 22.5 27.5 14 38 Z" fill="${fill}"/>
    <circle cx="14" cy="14" r="5.2" fill="white"/>
  </svg>`;

const createTeardropIcon = (L: any, color: string, label: string) =>
  new L.DivIcon({
    html: `
      <div style="position:relative;width:28px;display:flex;flex-direction:column;align-items:center;z-index:10;">
        ${teardropSvg(color)}
        ${
          label
            ? `<div style="margin-top:2px;font-weight:700;font-size:9px;color:#0f172a;background:rgba(255,255,255,0.95);padding:2px 5px;border-radius:4px;white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis;pointer-events:none;">${label}</div>`
            : ""
        }
      </div>
    `,
    className: "",
    iconSize: [28, 52],
    iconAnchor: [14, 40],
  });

type ApprovedShop = {
  shop_id: string;
  business_id?: string;
  shop_name: string;
  shop_description?: string | null;
  shop_address: string;
  latitude: number;
  longitude: number;
  contact_number?: string | null;
  queue_capacity?: number | null;
  rules_description?: string | null;
  grants_reward_points?: boolean;
  accepts_point_redemption?: boolean;
  min_points_for_redemption?: number | null;
  reward_type?: string | null;
  reward_value?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  shop_photo_url?: string | null;
  photo_urls?: string[];
  owner_id?: string | null;
  owner_name?: string | null;
  owner_email?: string | null;
  shop_email?: string | null;
};

const toCoord = (value: unknown): number => {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? n : NaN;
};

const photoUrlsFrom = (urls?: string[] | null, fallback?: string | null) => {
  if (urls?.length) return urls.filter(Boolean);
  if (fallback) return [fallback];
  return [];
};

const pushField = (
  fields: PlaceDetailField[],
  label: string,
  value: unknown,
  opts?: { mono?: boolean; fullWidth?: boolean }
) => {
  if (value == null || value === "") return;
  const text = typeof value === "boolean" ? (value ? "Yes" : "No") : String(value).trim();
  if (!text) return;
  fields.push({ label, value: text, ...opts });
};

const formatMapDate = (iso?: string | null) => {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
};

const shortId = (id: string) => (id.length > 14 ? `${id.slice(0, 8)}…` : id);

const rewardSummary = (node: ApprovedShop) => {
  const parts: string[] = [];
  if (node.grants_reward_points) parts.push("Earn points");
  if (node.accepts_point_redemption) {
    parts.push(`Redeem (${node.min_points_for_redemption ?? 100}+ pts)`);
  }
  if (node.reward_type != null && node.reward_value != null) {
    const val =
      node.reward_type === "percent" ? `${node.reward_value}%` : `${node.reward_value} pts`;
    parts.push(`Default reward: ${val}`);
  }
  return parts.length ? parts.join(" · ") : null;
};

const approvedDetailFields = (node: ApprovedShop, photoCount: number): PlaceDetailField[] => {
  const fields: PlaceDetailField[] = [];
  pushField(fields, "Shop Name", node.shop_name);
  pushField(fields, "Shop ID", node.shop_id, { mono: true });
  pushField(fields, "Owner Name", node.owner_name || "Unassigned");
  pushField(fields, "Owner ID", node.owner_id || "Unassigned", { mono: true });
  pushField(fields, "Owner Email / Shop Email", node.owner_email || node.shop_email || "Unassigned", { fullWidth: true });
  pushField(fields, "Contact", node.contact_number);
  pushField(fields, "Queue capacity", node.queue_capacity);
  pushField(fields, "Description", node.shop_description, { fullWidth: true });
  pushField(fields, "Shop rules", node.rules_description, { fullWidth: true });
  pushField(fields, "Rewards", rewardSummary(node), { fullWidth: true });
  pushField(fields, "Gallery", photoCount > 0 ? `${photoCount} photo${photoCount === 1 ? "" : "s"}` : null);
  pushField(fields, "Business ID", node.business_id, { mono: true });
  pushField(fields, "Listed", formatMapDate(node.created_at));
  pushField(fields, "Last updated", formatMapDate(node.updated_at));
  return fields;
};

const layerDetailFields = (
  node: {
    id: string;
    operating_hours?: string | null;
    notes?: string;
    photo_urls?: string[];
    photo_url?: string;
  },
  photoCount: number
): PlaceDetailField[] => {
  const fields: PlaceDetailField[] = [];
  pushField(fields, "Operating hours", node.operating_hours, { fullWidth: true });
  pushField(fields, "Notes", node.notes, { fullWidth: true });
  pushField(fields, "Gallery", photoCount > 0 ? `${photoCount} photo${photoCount === 1 ? "" : "s"}` : null);
  pushField(fields, "Layer ID", shortId(node.id), { mono: true });
  return fields;
};

const placeFromApproved = (node: ApprovedShop): SelectedPlace => {
  const photoUrls = photoUrlsFrom(node.photo_urls, node.shop_photo_url);
  return {
    rowId: `approved-${node.shop_id}`,
    id: node.shop_id,
    type: "approved",
    name: node.shop_name,
    statusLabel: "Approved carwash",
    address: node.shop_address,
    contact: node.contact_number,
    queueCapacity: node.queue_capacity,
    photoUrls,
    latitude: toCoord(node.latitude),
    longitude: toCoord(node.longitude),
    fields: approvedDetailFields(node, photoUrls.length),
  };
};

const placeFromLayer = (node: {
  id: string;
  name: string;
  marker_type: string;
  address?: string;
  operating_hours?: string | null;
  notes?: string;
  photo_urls?: string[];
  photo_url?: string;
  latitude: unknown;
  longitude: unknown;
}): SelectedPlace => {
  const isPee = node.marker_type === "public_restroom";
  const photoUrls = photoUrlsFrom(
    Array.isArray(node.photo_urls) ? node.photo_urls : undefined,
    node.photo_url
  );
  return {
    rowId: `${isPee ? "pee" : "vendo"}-${node.id}`,
    id: node.id,
    type: isPee ? "pee" : "vendo",
    name: node.name,
    statusLabel: isPee ? "Public restroom" : "Pisonet / vendo",
    address: node.address || "",
    notes: node.notes || "",
    photoUrls,
    latitude: toCoord(node.latitude),
    longitude: toCoord(node.longitude),
    fields: layerDetailFields(node, photoUrls.length),
  };
};

type DisplayNode = {
  id: string;
  type: "approved" | "pee" | "vendo";
  name: string;
  area: string;
  latitude: number;
  longitude: number;
};

const CENTER: [number, number] = [10.69, 122.95];

const collectMapPoints = (
  approved: ApprovedShop[],
  layers: { latitude: unknown; longitude: unknown }[]
): [number, number][] => {
  const points: [number, number][] = [];
  const push = (lat: unknown, lng: unknown) => {
    const la = toCoord(lat);
    const lo = toCoord(lng);
    if (Number.isFinite(la) && Number.isFinite(lo)) points.push([la, lo]);
  };
  approved.forEach((n) => push(n.latitude, n.longitude));
  layers.forEach((n) => push(n.latitude, n.longitude));
  return points;
};

const matchThirdDistrictPlace = (address: string): string | null => {
  const text = (address || "").toLowerCase();
  if (!text) return null;
  const places = [
    "Bacolod City",
    "Silay City",
    "Talisay City",
    "Victorias City",
    "Enrique B. Magalona",
    "Murcia",
  ];
  for (const p of places) {
    if (text.includes(p.toLowerCase())) return p;
    const clean = p.toLowerCase().replace(" city", "");
    if (text.includes(clean)) return p;
  }
  if (text.includes("magalona")) return "Enrique B. Magalona";
  return null;
};

const matchesLocationSearch = (
  rawQuery: string,
  lat: number,
  lng: number,
  name: string,
  address: string,
  notes: string = "",
  category: "approved" | "pee" | "vendo"
): boolean => {
  const raw = rawQuery.trim().toLowerCase();
  if (!raw) return true;

  const terms = raw.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;

  let queriedCity: string | null = null;
  const knownCities = ["talisay", "bacolod", "silay", "victorias", "murcia", "magalona"];
  for (const c of knownCities) {
    if (raw === c || terms.includes(c) || (c.length >= 4 && c.startsWith(raw))) {
      queriedCity = c;
      break;
    }
  }
  if (!queriedCity) {
    if (raw.startsWith("tali") || terms.some((t) => t.startsWith("tali"))) queriedCity = "talisay";
    else if (raw.startsWith("baco") || terms.some((t) => t.startsWith("baco"))) queriedCity = "bacolod";
    else if (raw.startsWith("sila") || terms.some((t) => t.startsWith("sila"))) queriedCity = "silay";
    else if (raw.startsWith("vict") || terms.some((t) => t.startsWith("vict"))) queriedCity = "victorias";
    else if (raw.startsWith("murc") || terms.some((t) => t.startsWith("murc"))) queriedCity = "murcia";
  }

  const zone = (getOwnerShopZoneName(lat, lng) || "").toLowerCase();
  const lowerAddr = (address || "").toLowerCase();
  const districtPlace = (matchThirdDistrictPlace(address) || "").toLowerCase();

  if (queriedCity) {
    const belongs = zone.includes(queriedCity) || lowerAddr.includes(queriedCity) || districtPlace.includes(queriedCity);
    if (!belongs) return false;
  }

  const categoryAliases: string[] = [];
  if (category === "approved") {
    categoryAliases.push("car wash", "carwash", "auto detailing", "car care");
  } else if (category === "pee") {
    categoryAliases.push("pee", "pee station", "public restroom", "restroom", "comfort room", "toilet", "cr", "bathroom");
  } else if (category === "vendo") {
    categoryAliases.push("peso vendo", "vendo", "peso", "pisonet", "coin wash", "diy", "self service");
  }

  const allText = [name, address, zone, districtPlace, notes, ...categoryAliases].join(" ").toLowerCase();

  for (const t of terms) {
    if (queriedCity && queriedCity.includes(t)) continue;
    if (category === "pee" && ["pee", "cr", "restroom", "toilet", "comfort"].includes(t)) continue;
    if (category === "vendo" && ["peso", "vendo", "pisonet", "coin", "diy"].includes(t)) continue;
    if (category === "approved" && ["car", "wash", "carwash"].includes(t)) continue;

    if (t.length <= 2) {
      const reg = new RegExp(`\\b${t}\\b`, "i");
      if (!reg.test(allText)) return false;
    } else {
      if (!allText.includes(t)) return false;
    }
  }

  return true;
};

type MapCategoryFilter = "all" | "approved" | "pee" | "vendo";

const CATEGORY_FILTERS: {
  key: MapCategoryFilter;
  color: string;
  activeBorder: string;
  icon: typeof Car;
  label: string;
  shortLabel: string;
}[] = [
  { key: "all", color: "bg-teal-600", activeBorder: "border-teal-400", icon: Layers, label: "All facilities", shortLabel: "All" },
  { key: "approved", color: "bg-red-600", activeBorder: "border-red-400", icon: Car, label: "Carwash shops", shortLabel: "Carwash" },
  { key: "pee", color: "bg-sky-600", activeBorder: "border-sky-400", icon: Droplets, label: "Public restrooms", shortLabel: "Restrooms" },
  { key: "vendo", color: "bg-amber-600", activeBorder: "border-amber-400", icon: Coins, label: "Vendo machines", shortLabel: "Vendo" },
];

function MapCategoryFilterGrid({
  categoryFilter,
  onSelect,
  counts,
}: {
  categoryFilter: MapCategoryFilter;
  onSelect: (key: MapCategoryFilter) => void;
  counts: { approved: number; pee: number; vendo: number };
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 w-full">
      {CATEGORY_FILTERS.map((item) => {
        const Icon = item.icon;
        const active = categoryFilter === item.key;
        const count =
          item.key === "all"
            ? counts.approved + counts.pee + counts.vendo
            : item.key === "approved"
              ? counts.approved
              : item.key === "pee"
                ? counts.pee
                : counts.vendo;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect(item.key)}
            aria-pressed={active}
            title={item.label}
            className={[
              "flex flex-col items-center justify-center gap-1 min-h-[56px] w-full rounded-xl px-2 py-2 transition-colors border-2",
              active
                ? `bg-white/15 ${item.activeBorder} text-white`
                : "bg-white/5 border-transparent text-white/60 hover:bg-white/10 hover:text-white/90",
            ].join(" ")}
          >
            <span
              className={`w-6 h-6 rounded-full ${item.color} flex items-center justify-center shrink-0`}
            >
              <Icon className="w-3 h-3 text-white" />
            </span>
            <span className="text-[9px] font-black uppercase tracking-wide leading-none">
              {item.shortLabel}
            </span>
            <span className="text-[8px] font-bold text-white/40 tabular-nums">{count}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function NetworkPage() {
  const { token } = useAuth();
  const searchParams = useSearchParams();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerLayerRef = useRef<any>(null);
  const markerByRowIdRef = useRef<Map<string, any>>(new Map());
  const didInitialFitRef = useRef(false);
  const didUrlFlyRef = useRef(false);
  const selectPlaceRef = useRef<(place: SelectedPlace | null) => void>(() => {});

  const [mapReady, setMapReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [approved, setApproved] = useState<ApprovedShop[]>([]);
  const [layers, setLayers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [layersError, setLayersError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlace | null>(null);
  const [showList, setShowList] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<MapCategoryFilter>("all");

  const selectedId = selectedPlace?.rowId ?? null;

  const mapPadLeft = useCallback(() => {
    if (typeof window === "undefined") return 48;
    if (window.innerWidth >= 1024 && selectedPlace) return DETAIL_PANEL_W + 24;
    return 48;
  }, [selectedPlace]);

  const selectPlace = useCallback((place: SelectedPlace | null) => {
    setSelectedPlace(place);
    if (place) {
      const marker = markerByRowIdRef.current.get(place.rowId);
      marker?.openPopup?.();
    } else {
      markerByRowIdRef.current.forEach((m) => m.closePopup?.());
    }
  }, []);

  const zoomToPlace = useCallback(
    (place: SelectedPlace) => {
      const map = mapInstanceRef.current;
      if (!map || typeof window === "undefined") return;
      const la = place.latitude;
      const lo = place.longitude;
      if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
      const L = require("leaflet");
      map.flyTo([la, lo], 15, {
        duration: 0.6,
        paddingTopLeft: L.point(mapPadLeft(), 48),
        paddingTopRight: L.point(300, 48),
        paddingBottomRight: L.point(48, 48),
      });
    },
    [mapPadLeft]
  );

  selectPlaceRef.current = selectPlace;

  const resolvePlaceFromDisplayNode = useCallback(
    (node: DisplayNode): SelectedPlace | null => {
      if (node.type === "approved") {
        const n = approved.find((s) => s.shop_id === node.id);
        return n ? placeFromApproved(n) : null;
      }
      const layer = layers.find((l) => l.id === node.id);
      return layer ? placeFromLayer(layer) : null;
    },
    [approved, layers]
  );

  const filteredApproved = useMemo(() => {
    if (categoryFilter !== "all" && categoryFilter !== "approved") return [];
    if (!searchQuery.trim()) return approved;
    return approved.filter((s) =>
      matchesLocationSearch(
        searchQuery,
        toCoord(s.latitude),
        toCoord(s.longitude),
        s.shop_name,
        s.shop_address,
        s.shop_description || "",
        "approved"
      )
    );
  }, [approved, categoryFilter, searchQuery]);

  const filteredLayers = useMemo(() => {
    let list = layers;
    if (categoryFilter === "pee") {
      list = layers.filter((l) => l.marker_type === "public_restroom");
    } else if (categoryFilter === "vendo") {
      list = layers.filter((l) => l.marker_type === "peso_vendo");
    } else if (categoryFilter !== "all") {
      return [];
    }

    if (!searchQuery.trim()) return list;
    return list.filter((l) =>
      matchesLocationSearch(
        searchQuery,
        toCoord(l.latitude),
        toCoord(l.longitude),
        l.name,
        l.address || "",
        l.notes || "",
        l.marker_type === "public_restroom" ? "pee" : "vendo"
      )
    );
  }, [layers, categoryFilter, searchQuery]);

  const fitAllMarkers = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map || typeof window === "undefined") return;
    const L = require("leaflet");
    const points = collectMapPoints(filteredApproved, filteredLayers);
    const pad = L.point(mapPadLeft(), 48);
    if (points.length === 0) {
      map.flyTo(CENTER, 11, {
        duration: 0.6,
        paddingTopLeft: pad,
        paddingBottomRight: L.point(48, 48),
      });
      return;
    }
    if (points.length === 1) {
      map.flyTo(points[0], 14, {
        duration: 0.6,
        paddingTopLeft: pad,
        paddingBottomRight: L.point(48, 48),
      });
      return;
    }
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: pad,
      paddingBottomRight: L.point(48, 48),
      maxZoom: 14,
      duration: 0.6,
    });
  }, [filteredApproved, filteredLayers, mapPadLeft]);

  const fetchMapData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) return;
      try {
        if (!opts?.silent) setRefreshing(true);
        setError(null);
        setLayersError(null);
        const [shopRes, layerRes] = await Promise.all([
          apiFetch("/admin/maps/shops", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          apiFetch("/maps/layers"),
        ]);

        const shopData = await shopRes.json();
        const layerData = await layerRes.json();

        if (!shopRes.ok) throw new Error(shopData.error || "Failed to fetch map records");

        setApproved(Array.isArray(shopData.approved) ? shopData.approved : []);

        if (!layerRes.ok) {
          setLayers([]);
          setLayersError(layerData.error || "Could not load restrooms / vendo pins");
        } else {
          setLayers(Array.isArray(layerData.markers) ? layerData.markers : []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch map records");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (token) fetchMapData();
  }, [token, fetchMapData]);

  useVisibilityAwarePoll(
    () => {
      if (token) void fetchMapData({ silent: true });
    },
    ADMIN_BACKGROUND_POLL_MS,
    Boolean(token)
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!mapRef.current || mapInstanceRef.current) return;

    const L = require("leaflet");

    const map = L.map(mapRef.current, {
      center: CENTER,
      zoom: 11,
      zoomControl: false,
    });

    L.tileLayer(STREET_TILE_URL, {
      attribution: STREET_TILE_ATTRIBUTION,
      maxZoom: 19,
      subdomains: [...STREET_TILE_SUBDOMAINS],
      referrerPolicy: "strict-origin-when-cross-origin",
    }).addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    setMapReady(true);

    const invalidate = () => map.invalidateSize();
    setTimeout(invalidate, 150);

    const onResize = () => invalidate();
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      markerLayerRef.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !mapReady || loading || !markerLayerRef.current) return;

    const L = require("leaflet");
    markerLayerRef.current.clearLayers();
    markerByRowIdRef.current.clear();

    const addMarker = (place: SelectedPlace, icon: any) => {
      const la = place.latitude;
      const lo = place.longitude;
      if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
      const marker = L.marker([la, lo], { icon }).addTo(markerLayerRef.current!);
      markerByRowIdRef.current.set(place.rowId, marker);
      attachMapPopup(L, marker, buildMapPopupHtmlFromPlace(place), {
        onClick: () => selectPlaceRef.current(place),
        paddingTopLeft: DETAIL_PANEL_W + 24,
      });
    };

    filteredApproved.forEach((node) => {
      const icon = createTeardropIcon(L, PIN_RED, node.shop_name);
      addMarker(placeFromApproved(node), icon);
    });

    filteredLayers.forEach((node) => {
      const isPee = node.marker_type === "public_restroom";
      const color = isPee ? PIN_BLUE : PIN_AMBER;
      const icon = createTeardropIcon(L, color, node.name);
      addMarker(placeFromLayer(node), icon);
    });
  }, [filteredApproved, filteredLayers, mapReady, loading]);

  useEffect(() => {
    if (loading || typeof window === "undefined") return;
    const map = mapInstanceRef.current;
    if (!map) return;

    const urlLat = searchParams.get("lat");
    const urlLng = searchParams.get("lng");
    if (urlLat && urlLng && !didUrlFlyRef.current) {
      const la = toCoord(urlLat);
      const lo = toCoord(urlLng);
      if (Number.isFinite(la) && Number.isFinite(lo)) {
        didUrlFlyRef.current = true;
        map.flyTo([la, lo], 15, { duration: 0.8 });
        return;
      }
    }

    if (!didInitialFitRef.current) {
      const points = collectMapPoints(filteredApproved, filteredLayers);
      if (points.length > 0) {
        didInitialFitRef.current = true;
        const L = require("leaflet");
        if (points.length === 1) map.flyTo(points[0], 14, { duration: 0.6 });
        else map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 14 });
      }
    }
  }, [loading, filteredApproved, filteredLayers, searchParams]);

  useEffect(() => {
    if (categoryFilter === "all") return;
    if (selectedPlace && selectedPlace.type !== categoryFilter) {
      setSelectedPlace(null);
    }
    if (!loading && mapReady) {
      fitAllMarkers();
    }
  }, [categoryFilter, selectedPlace, loading, mapReady, fitAllMarkers]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      map.invalidateSize({ pan: false, animate: false });
    }, 200);
    return () => clearTimeout(t);
  }, [showList, selectedPlace]);

  const allNodes = useMemo<DisplayNode[]>(() => {
    const rows: DisplayNode[] = [
      ...filteredApproved.map((n) => ({
        id: n.shop_id,
        type: "approved" as const,
        name: n.shop_name,
        area: n.shop_address,
        latitude: toCoord(n.latitude),
        longitude: toCoord(n.longitude),
      })),
      ...filteredLayers.map((n) => ({
        id: n.id,
        type: (n.marker_type === "public_restroom" ? "pee" : "vendo") as "pee" | "vendo",
        name: n.name,
        area: n.address || "",
        latitude: toCoord(n.latitude),
        longitude: toCoord(n.longitude),
      })),
    ];

    return rows.filter(
      (n) => Number.isFinite(n.latitude) && Number.isFinite(n.longitude)
    );
  }, [filteredApproved, filteredLayers]);

  const counts = useMemo(
    () => ({
      approved: approved.length,
      pee: layers.filter((l) => l.marker_type === "public_restroom").length,
      vendo: layers.filter((l) => l.marker_type === "peso_vendo").length,
    }),
    [approved, layers]
  );

  const handleZoom = (delta: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setZoom(map.getZoom() + delta);
  };

  const handleRecenter = () => {
    fitAllMarkers();
  };

  const nodeTypeStyle = (type: DisplayNode["type"]) => {
    switch (type) {
      case "approved":
        return { bg: "bg-blue-600", badge: "text-blue-300", dot: "bg-blue-400" };
      case "pee":
        return { bg: "bg-cyan-600", badge: "text-cyan-300", dot: "bg-cyan-400" };
      default:
        return { bg: "bg-amber-600", badge: "text-amber-300", dot: "bg-amber-400" };
    }
  };

  return (
    <div className="network-map-shell animate-in">
      {/* Compact map header */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 border-b border-white/5 bg-black/20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-500/30 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4 text-teal-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-black italic tracking-tight uppercase text-white truncate">
              Facilities
            </h1>
            <p className="text-[9px] text-teal-400/80 font-bold uppercase tracking-widest">
              Negros Occidental · Live facilities
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden sm:flex items-center gap-2 network-map-overlay px-3 py-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] font-black text-white/70 uppercase tracking-wider">
              {allNodes.length} on map
            </span>
            <span className="text-white/20">|</span>
            <span className="text-[10px] font-bold text-blue-300">{counts.approved} shops</span>
          </div>
          <button
            type="button"
            onClick={() => fetchMapData()}
            disabled={refreshing}
            className="network-map-overlay px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white/80 flex items-center gap-1.5 disabled:opacity-50"
            aria-label="Refresh map data"
          >
            <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowList((v) => !v)}
            className="lg:hidden network-map-overlay px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white/80"
          >
            {showList ? "Hide list" : "Show list"}
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 gap-2 p-2">
        {/* Place details — hidden until a pin is clicked; node list stays on the right */}
        {selectedPlace ? (
          <aside
            className="network-map-detail-panel shrink-0 flex flex-col w-[min(92vw,400px)] lg:w-[400px] min-h-0 self-stretch overflow-hidden animate-in fade-in slide-in-from-left-4 duration-200 max-lg:fixed max-lg:z-[60] max-lg:left-2 max-lg:bottom-3 max-lg:rounded-[20px] max-lg:shadow-2xl"
          >
            <MapPlaceDetailPanel place={selectedPlace} onClose={() => selectPlace(null)} />
          </aside>
        ) : null}

        {/* Map canvas */}
        <div className="network-map-frame flex-1 min-w-0 min-h-0">
          <div ref={mapRef} className="absolute inset-0 w-full h-full" />

          {/* Zoom controls */}
          <div className="absolute top-3 right-3 z-[1000] flex flex-col gap-1 pointer-events-auto">
            <button
              type="button"
              onClick={() => handleZoom(1)}
              className="network-map-overlay w-9 h-9 flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(-1)}
              className="network-map-overlay w-9 h-9 flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRecenter}
              className="network-map-overlay w-9 h-9 flex items-center justify-center text-teal-400 hover:bg-white/10 transition-colors"
              aria-label="Fit map to all pins"
              title="Fit all pins"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          {/* Category filters */}
          <div className="absolute bottom-3 left-3 z-[1000] pointer-events-auto w-[220px] max-w-[calc(100vw-1.5rem)]">
            <div className="network-map-overlay p-3 space-y-2.5">
              <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                <Layers className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span className="text-[9px] font-black text-white/50 uppercase tracking-widest">
                  Show on map
                </span>
              </div>
              <MapCategoryFilterGrid
                categoryFilter={categoryFilter}
                onSelect={setCategoryFilter}
                counts={counts}
              />
            </div>
          </div>

          {loading && (
            <div className="absolute inset-0 z-[500] flex items-center justify-center bg-black/40 backdrop-blur-sm">
              <span className="text-[10px] font-black uppercase tracking-widest text-white/70">
                Syncing map…
              </span>
            </div>
          )}
        </div>

        {/* Node list — right sidebar (original position) */}
        <aside
          className={`${
            showList ? "flex" : "hidden"
          } lg:flex flex-col w-full lg:w-72 xl:w-80 shrink-0 glass-card overflow-hidden min-h-0 self-stretch`}
        >
          <div className="p-3 border-b border-white/5 shrink-0 space-y-2">
            <h2 className="text-[10px] font-black text-white/50 uppercase tracking-[0.2em]">
              Places on map
            </h2>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
              <input
                type="text"
                placeholder="Search locations…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-8 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-bold text-white placeholder:text-white/25 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-white/40 hover:text-white transition-colors"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
            <div className="pt-1">
              <p className="text-[8px] font-black text-white/30 uppercase tracking-widest mb-1.5">
                Filter by type
              </p>
              <MapCategoryFilterGrid
                categoryFilter={categoryFilter}
                onSelect={setCategoryFilter}
                counts={counts}
              />
            </div>
            {error ? <p className="text-[10px] text-red-400 font-bold">{error}</p> : null}
            {layersError ? (
              <p className="text-[10px] text-amber-400 font-bold">{layersError}</p>
            ) : null}
            {!loading && counts.pee + counts.vendo > 0 ? (
              <p className="text-[9px] text-white/35 font-bold">
                Tip: click a row to zoom the map and open details; click a pin on the map for details only.
              </p>
            ) : null}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5 min-h-0 custom-scrollbar">
            {allNodes.length === 0 && !loading ? (
              <div className="dashboard-empty opacity-50 py-8 text-center px-3">
                <MapPin className="w-8 h-8 text-white/20 mx-auto" />
                <p className="text-[10px] font-black uppercase tracking-widest text-white/40 mt-2">
                  {searchQuery.trim()
                    ? `No locations found in "${searchQuery.trim()}"`
                    : "No nodes on map yet"}
                </p>
                {searchQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="mt-2 text-[10px] font-bold text-teal-400 hover:text-teal-300 underline"
                  >
                    Clear search
                  </button>
                ) : null}
              </div>
            ) : (
              allNodes.map((node) => {
                const style = nodeTypeStyle(node.type);
                const rowId = `${node.type}-${node.id}`;
                const isSelected = selectedId === rowId;
                return (
                  <button
                    key={rowId}
                    type="button"
                    onClick={() => {
                      const place = resolvePlaceFromDisplayNode(node);
                      if (!place) return;
                      selectPlace(place);
                      zoomToPlace(place);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                      isSelected
                        ? "border-teal-500/50 bg-teal-500/10"
                        : "border-white/5 bg-white/[0.02] hover:bg-white/5 hover:border-white/10"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-lg ${style.bg} flex items-center justify-center shrink-0`}
                      >
                        {node.type === "approved" ? (
                          <Car className="w-4 h-4 text-white" />
                        ) : node.type === "vendo" ? (
                          <Coins className="w-4 h-4 text-white" />
                        ) : (
                          <Droplets className="w-4 h-4 text-white" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <span className="text-xs font-bold text-white truncate">{node.name}</span>
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
                        </div>
                        <p className={`text-[9px] font-black uppercase tracking-wider ${style.badge}`}>
                          {node.type === "approved"
                            ? "Active carwash"
                            : node.type === "pee"
                              ? "Public restroom"
                              : "Vendo machine"}
                        </p>
                        <p className="text-[9px] text-white/35 truncate mt-0.5 flex items-center gap-1">
                          <Navigation className="w-2.5 h-2.5 shrink-0" />
                          {node.area || "No address"}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
