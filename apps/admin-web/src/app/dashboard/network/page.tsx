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
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";

import { useAuth } from "@/contexts/AuthContext";
import { createCarwashLeafletIcon } from "@/lib/leaflet-carwash-icon";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

const PIN_BLUE = "#0284C7";
const PIN_AMBER = "#D97706";
const PIN_PENDING = "#F59E0B";

const teardropSvg = (fill: string) => `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 40" width="28" height="40" style="display:block;filter:drop-shadow(0 2px 5px rgba(0,0,0,0.35))">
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
            ? `<div style="margin-top:2px;font-weight:700;font-size:9px;color:#0f172a;background:rgba(255,255,255,0.95);padding:2px 5px;border-radius:4px;box-shadow:0 1px 3px rgba(0,0,0,0.15);white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis;pointer-events:none;">${label}</div>`
            : ""
        }
      </div>
    `,
    className: "",
    iconSize: [28, 52],
    iconAnchor: [14, 40],
  });

type PendingShop = {
  pending_id: string;
  shop_name: string;
  shop_address: string;
  latitude: number;
  longitude: number;
  status: string;
};

type ApprovedShop = {
  shop_id: string;
  shop_name: string;
  shop_address: string;
  latitude: number;
  longitude: number;
};

type DisplayNode = {
  id: string;
  type: "approved" | "pending" | "pee" | "vendo";
  name: string;
  area: string;
  latitude: number;
  longitude: number;
};

const CENTER: [number, number] = [10.69, 122.95];

const LEGEND = [
  { key: "approved", color: "bg-red-600", icon: Car, label: "Carwash shops" },
  { key: "pending", color: "bg-amber-500", icon: Droplets, label: "Pending approval" },
  { key: "pee", color: "bg-sky-600", icon: Droplets, label: "Public restrooms" },
  { key: "vendo", color: "bg-amber-600", icon: Coins, label: "Vendo machines" },
] as const;

export default function NetworkPage() {
  const { token } = useAuth();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerLayerRef = useRef<any>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [pending, setPending] = useState<PendingShop[]>([]);
  const [approved, setApproved] = useState<ApprovedShop[]>([]);
  const [layers, setLayers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showList, setShowList] = useState(true);

  const flyTo = useCallback((lat: number, lng: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.flyTo([lat, lng], 14, { duration: 0.8 });
  }, []);

  useEffect(() => {
    let cancelled = false;

    const fetchMapData = async () => {
      try {
        setError(null);
        const [shopRes, layerRes] = await Promise.all([
          fetch(`${API_URL}/admin/maps/shops`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/maps/layers`),
        ]);

        const shopData = await shopRes.json();
        const layerData = await layerRes.json();

        if (!shopRes.ok) throw new Error(shopData.error || "Failed to fetch map records");

        if (cancelled) return;

        setPending(Array.isArray(shopData.pending) ? shopData.pending : []);
        setApproved(Array.isArray(shopData.approved) ? shopData.approved : []);
        setLayers(Array.isArray(layerData.markers) ? layerData.markers : []);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to fetch map records");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (token) fetchMapData();
    const interval = setInterval(() => {
      if (token) fetchMapData();
    }, 15000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [token]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!mapRef.current || mapInstanceRef.current) return;

    const L = require("leaflet");

    const map = L.map(mapRef.current, {
      center: CENTER,
      zoom: 11,
      zoomControl: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      className: "network-map-tiles",
    }).addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    const invalidate = () => map.invalidateSize();
    setTimeout(invalidate, 150);

    const onResize = () => invalidate();
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !markerLayerRef.current) return;

    const L = require("leaflet");
    markerLayerRef.current.clearLayers();

    const carwashIcon = createCarwashLeafletIcon(L);

    approved.forEach((node) => {
      L.marker([node.latitude, node.longitude], { icon: carwashIcon })
        .bindPopup(`<strong>${node.shop_name}</strong><br/>Approved carwash`)
        .addTo(markerLayerRef.current!);
    });

    pending.forEach((node) => {
      const icon = createTeardropIcon(L, PIN_PENDING, node.shop_name);
      L.marker([node.latitude, node.longitude], { icon })
        .bindPopup(`<strong>${node.shop_name}</strong><br/>Pending review`)
        .addTo(markerLayerRef.current!);
    });

    layers.forEach((node) => {
      const isPee = node.marker_type === "public_restroom";
      const color = isPee ? PIN_BLUE : PIN_AMBER;
      const icon = createTeardropIcon(L, color, node.name);
      L.marker([node.latitude, node.longitude], { icon })
        .bindPopup(`<strong>${node.name}</strong>`)
        .addTo(markerLayerRef.current!);
    });
  }, [approved, pending, layers]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const t = setTimeout(() => map.invalidateSize(), 200);
    return () => clearTimeout(t);
  }, [showList]);

  const allNodes = useMemo<DisplayNode[]>(() => {
    const rows: DisplayNode[] = [
      ...approved.map((n) => ({
        id: n.shop_id,
        type: "approved" as const,
        name: n.shop_name,
        area: n.shop_address,
        latitude: n.latitude,
        longitude: n.longitude,
      })),
      ...pending.map((n) => ({
        id: n.pending_id,
        type: "pending" as const,
        name: n.shop_name,
        area: n.shop_address,
        latitude: n.latitude,
        longitude: n.longitude,
      })),
      ...layers.map((n) => ({
        id: n.id,
        type: (n.marker_type === "public_restroom" ? "pee" : "vendo") as "pee" | "vendo",
        name: n.name,
        area: n.address || "",
        latitude: n.latitude,
        longitude: n.longitude,
      })),
    ];

    const query = searchQuery.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter(
      (n) =>
        n.name.toLowerCase().includes(query) ||
        n.area.toLowerCase().includes(query)
    );
  }, [approved, pending, layers, searchQuery]);

  const counts = useMemo(
    () => ({
      approved: approved.length,
      pending: pending.length,
      pee: layers.filter((l) => l.marker_type === "public_restroom").length,
      vendo: layers.filter((l) => l.marker_type === "peso_vendo").length,
    }),
    [approved, pending, layers]
  );

  const handleZoom = (delta: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setZoom(map.getZoom() + delta);
  };

  const handleRecenter = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.flyTo(CENTER, 11, { duration: 0.6 });
  };

  const nodeTypeStyle = (type: DisplayNode["type"]) => {
    switch (type) {
      case "approved":
        return { bg: "bg-blue-600", badge: "text-blue-300", dot: "bg-blue-400" };
      case "pending":
        return { bg: "bg-amber-500", badge: "text-amber-300", dot: "bg-amber-400" };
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
              Fleet Map
            </h1>
            <p className="text-[9px] text-teal-400/80 font-bold uppercase tracking-widest">
              Negros Occidental · Live nodes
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
            <span className="text-[10px] font-bold text-amber-300">{counts.pending} pending</span>
          </div>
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
              aria-label="Recenter map"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          {/* Legend */}
          <div className="absolute bottom-3 left-3 z-[1000] pointer-events-auto max-w-[220px]">
            <div className="network-map-overlay p-3">
              <div className="flex items-center gap-2 mb-2">
                <Layers className="w-3.5 h-3.5 text-teal-400" />
                <span className="text-[9px] font-black text-white/50 uppercase tracking-widest">
                  Map layers
                </span>
              </div>
              <div className="space-y-2">
                {LEGEND.map((item) => {
                  const Icon = item.icon;
                  const count =
                    item.key === "approved"
                      ? counts.approved
                      : item.key === "pending"
                        ? counts.pending
                        : item.key === "pee"
                          ? counts.pee
                          : counts.vendo;
                  return (
                    <div key={item.key} className="flex items-center gap-2">
                      <div
                        className={`w-6 h-6 rounded-full ${item.color} flex items-center justify-center shrink-0`}
                      >
                        <Icon className="w-3 h-3 text-white" />
                      </div>
                      <span className="text-[10px] font-bold text-white/80 leading-tight">
                        {item.label}
                        <span className="text-white/40 ml-1">({count})</span>
                      </span>
                    </div>
                  );
                })}
              </div>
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

        {/* Node list — dark glass panel */}
        <aside
          className={`${
            showList ? "flex" : "hidden"
          } lg:flex flex-col w-full lg:w-72 xl:w-80 shrink-0 glass-card overflow-hidden min-h-0 self-stretch`}
        >
          <div className="p-3 border-b border-white/5 shrink-0 space-y-2">
            <h2 className="text-[10px] font-black text-white/50 uppercase tracking-[0.2em]">
              Nodes on map
            </h2>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
              <input
                type="text"
                placeholder="Search locations…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-bold text-white placeholder:text-white/25 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>
            {error ? (
              <p className="text-[10px] text-red-400 font-bold">{error}</p>
            ) : null}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5 min-h-0 custom-scrollbar">
            {allNodes.length === 0 && !loading ? (
              <div className="dashboard-empty opacity-50 py-8">
                <MapPin className="w-8 h-8 text-white/20" />
                <p className="text-[10px] font-black uppercase tracking-widest text-white/30 text-center">
                  No nodes on map yet
                </p>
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
                      setSelectedId(rowId);
                      flyTo(node.latitude, node.longitude);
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
                          <span className="text-xs font-bold text-white truncate">
                            {node.name}
                          </span>
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`}
                          />
                        </div>
                        <p className={`text-[9px] font-black uppercase tracking-wider ${style.badge}`}>
                          {node.type === "approved"
                            ? "Live shop"
                            : node.type === "pending"
                              ? "Pending"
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
