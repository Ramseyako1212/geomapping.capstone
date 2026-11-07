"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { STREET_TILE_ATTRIBUTION, STREET_TILE_SUBDOMAINS, STREET_TILE_URL } from "@/lib/map-tiles";
import { MapPin, ExternalLink } from "lucide-react";

interface PinnedLocationMapProps {
  latitude: number | string;
  longitude: number | string;
  shopName?: string;
  height?: string;
  className?: string;
}

const teardropSvg = (fill: string) => `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 40" width="28" height="40" style="display:block;position:relative;z-index:1">
    <path d="M14 38 C5.5 27.5 2 21.5 2 14 A12 12 0 0 1 26 14 C26 21.5 22.5 27.5 14 38 Z" fill="${fill}"/>
    <circle cx="14" cy="14" r="5.2" fill="white"/>
  </svg>`;

export default function PinnedLocationMap({
  latitude,
  longitude,
  shopName,
  height = "180px",
  className = "",
}: PinnedLocationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);

  const lat = typeof latitude === "number" ? latitude : parseFloat(String(latitude));
  const lng = typeof longitude === "number" ? longitude : parseFloat(String(longitude));
  const isValid = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;

  useEffect(() => {
    if (typeof window === "undefined" || !containerRef.current || !isValid) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const L = require("leaflet");

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer(STREET_TILE_URL, {
      attribution: STREET_TILE_ATTRIBUTION,
      maxZoom: 19,
      subdomains: [...STREET_TILE_SUBDOMAINS],
      referrerPolicy: "strict-origin-when-cross-origin",
    }).addTo(map);

    const pinIcon = new L.DivIcon({
      html: `
        <div style="position:relative;width:28px;display:flex;flex-direction:column;align-items:center;">
          ${teardropSvg("#0D9488")}
          ${
            shopName
              ? `<div style="margin-top:2px;font-weight:700;font-size:10px;color:#0f172a;background:rgba(255,255,255,0.95);padding:2px 6px;border-radius:4px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.2);">${shopName}</div>`
              : ""
          }
        </div>
      `,
      className: "",
      iconSize: [28, 48],
      iconAnchor: [14, 38],
    });

    L.marker([lat, lng], { icon: pinIcon }).addTo(map);
    mapRef.current = map;

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 200);

    return () => {
      clearTimeout(timer);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [lat, lng, shopName, isValid]);

  if (!isValid) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-white/10 bg-white/5 text-xs text-slate-400 ${className}`}
        style={{ height }}
      >
        <MapPin size={16} className="mr-2 text-slate-500" />
        No valid coordinates available
      </div>
    );
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5 font-semibold text-teal-400">
          <MapPin size={13} /> Pinned Shop Location
        </span>
        <a
          href={`https://www.google.com/maps?q=${lat},${lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 hover:text-white transition-colors"
        >
          Open External Map <ExternalLink size={11} />
        </a>
      </div>
      <div
        ref={containerRef}
        className="w-full rounded-xl overflow-hidden border border-white/10 shadow-inner z-0"
        style={{ height }}
      />
    </div>
  );
}
