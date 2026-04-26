"use client";

import { Navigation, Zap, Droplets, Coins } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type * as LType from "leaflet";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002/api";

const createIcon = (L: any, color: string, svg: string, label: string) =>
  new L.DivIcon({
    html: `
      <div style="width: 36px; height: 36px; background: ${color}; border-radius: 50%; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.2); display: flex; align-items: center; justify-content: center; border: 2px solid white; position: relative; z-index: 10;">
        ${svg}
        <div style="position: absolute; top: 100%; left: 50%; transform: translateX(-50%); margin-top: 6px; font-weight: bold; font-size: 10px; color: #1f2937; background: rgba(255,255,255,0.95); padding: 2px 6px; border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.1); white-space: nowrap; pointer-events: none;">
          ${label}
        </div>
      </div>
    `,
    className: "",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });

const carSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;
const dropletSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"></path></svg>`;

type PendingShop = {
  pending_id: string;
  shop_name: string;
  shop_address: string;
  latitude: number;
  longitude: number;
  status: string;
  submission_date?: string;
};

type ApprovedShop = {
  shop_id: string;
  shop_name: string;
  shop_address: string;
  latitude: number;
  longitude: number;
  updated_at?: string;
};

type DisplayNode = {
  id: string;
  type: "approved" | "pending";
  name: string;
  area: string;
  latitude: number;
  longitude: number;
};

const CENTER: [number, number] = [10.69, 122.95];

export default function NetworkPage() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerLayerRef = useRef<any>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [pending, setPending] = useState<PendingShop[]>([]);
  const [approved, setApproved] = useState<ApprovedShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchMapData = async () => {
      try {
        setError(null);
        const response = await fetch(`${API_URL}/admin/maps/shops`, { cache: "no-store" });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to fetch admin map records");
        }

        if (cancelled) return;

        setPending(Array.isArray(data.pending) ? data.pending : []);
        setApproved(Array.isArray(data.approved) ? data.approved : []);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Failed to fetch admin map records";
        setError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchMapData();
    const interval = setInterval(fetchMapData, 15000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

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
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      className: "map-tiles",
    }).addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    setTimeout(() => {
      map.invalidateSize();
    }, 100);

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!markerLayerRef.current) return;

    const L = require("leaflet");
    markerLayerRef.current.clearLayers();

    approved.forEach((node) => {
      const icon = createIcon(L, "#2563eb", carSvg, node.shop_name);
      L.marker([node.latitude, node.longitude], { icon })
        .bindPopup(`<strong>${node.shop_name}</strong><br/>Approved shop`)
        .addTo(markerLayerRef.current!);
    });

    pending.forEach((node) => {
      const icon = createIcon(L, "#f59e0b", dropletSvg, node.shop_name);
      L.marker([node.latitude, node.longitude], { icon })
        .bindPopup(`<strong>${node.shop_name}</strong><br/>${String(node.status || "pending").toUpperCase()}`)
        .addTo(markerLayerRef.current!);
    });
  }, [approved, pending]);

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
    ];

    const query = searchQuery.trim().toLowerCase();
    if (!query) return rows;

    return rows.filter((n) => n.name.toLowerCase().includes(query) || n.area.toLowerCase().includes(query));
  }, [approved, pending, searchQuery]);

  const totalNodes = allNodes.length;

  return (
    <div className="p-8 h-full flex flex-col overflow-hidden">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold italic mb-2 leading-none">NODE INFRASTRUCTURE</h1>
          <p className="text-gray-500 tracking-wide font-medium text-[10px] uppercase">NEGROS REGIONAL FLEET CONTROL</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-4 py-2 bg-white rounded-lg border border-gray-200 shadow-sm">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            <Navigation className="w-4 h-4 text-gray-600" />
            <span className="font-semibold text-xs">SYNC: {totalNodes} NODES</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 overflow-hidden min-h-0">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-200 overflow-hidden relative shadow-sm z-0">
          <div ref={mapRef} style={{ width: "100%", height: "100%" }} />

          <div className="absolute top-6 left-6 flex flex-col gap-3 z-[1000] pointer-events-none">
            <div className="bg-white/90 backdrop-blur-sm border border-gray-200 rounded-xl p-4 shadow-lg pointer-events-auto">
              <h3 className="text-[10px] font-bold text-gray-400 mb-3 tracking-widest uppercase">MAP LEGEND</h3>
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center shadow-md">
                    <Zap className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-700">Approved Carwash ({approved.length})</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center shadow-md">
                    <Droplets className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-700">Pending Review ({pending.length})</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center shadow-md">
                    <Coins className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-700">Other Layers (0)</span>
                </div>
              </div>
            </div>
          </div>

          <style>{`
            .leaflet-container { background: #f8fafc; z-index: 1; }
            .map-tiles { filter: grayscale(1) sepia(0.2) hue-rotate(180deg) opacity(0.8); }
          `}</style>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm flex flex-col gap-4 overflow-hidden">
          <div className="shrink-0">
            <h2 className="font-bold text-gray-900 tracking-wide uppercase text-sm">ACTIVE NETWORK DEPLOYMENTS</h2>
            <p className="text-[10px] text-gray-400 mt-1 font-bold uppercase tracking-wider">Real-time status across Negros Occidental</p>
          </div>

          <div className="relative shrink-0">
            <input
              type="text"
              placeholder="Search Active Nodes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-4 py-3 bg-gray-50/50 border border-gray-200 rounded-xl text-sm text-gray-600 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
            />
          </div>

          {loading ? <p className="text-xs text-gray-500">Loading synchronized map data...</p> : null}
          {error ? <p className="text-xs text-red-600">{error}</p> : null}

          <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar min-h-0">
            {allNodes.length === 0 ? (
              <div className="h-full min-h-[220px] flex items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/60">
                <p className="text-sm font-semibold text-gray-500">No nodes yet. Add your real map entries.</p>
              </div>
            ) : (
              allNodes.map((node) => (
                <div key={`${node.type}-${node.id}`} className="p-4 rounded-xl border border-gray-100 hover:border-blue-100 hover:bg-blue-50/30 transition-all group cursor-pointer">
                  <div className="flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-xl ${node.type === "approved" ? "bg-blue-600" : "bg-amber-500"} flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/10`}>
                      {node.type === "approved" ? <Zap className="w-6 h-6 text-white" /> : <Droplets className="w-6 h-6 text-white" />}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <h4 className="font-bold text-gray-900 text-sm leading-none">{node.name}</h4>
                        <div className="flex items-center gap-1.5">
                          <div className={`w-1.5 h-1.5 rounded-full ${node.type === "approved" ? "bg-green-500" : "bg-amber-500"}`} />
                          <span className={`text-[10px] font-black uppercase ${node.type === "approved" ? "text-green-600" : "text-amber-600"}`}>
                            {node.type === "approved" ? "Approved" : "Pending"}
                          </span>
                        </div>
                      </div>
                      <div className="text-[10px] font-bold text-blue-600 uppercase tracking-widest mb-1.5 leading-none">
                        {node.type === "approved" ? "LIVE ON USER MAP" : "ADMIN REVIEW QUEUE"}
                      </div>
                      <div className="flex items-center gap-1.5 text-gray-400">
                        <Navigation className="w-3 h-3" />
                        <span className="text-[10px] font-bold uppercase">{node.area}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
