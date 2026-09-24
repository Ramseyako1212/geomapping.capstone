'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { X, Loader2, MapPin, Navigation, AlertCircle, RefreshCw, Radio } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { useAuth } from '@/app/contexts/AuthContext';
import supabase from '@/lib/supabase';
import { createCarwashLeafletIcon } from '@/lib/leaflet-carwash-icon';
import { STREET_TILE_ATTRIBUTION, STREET_TILE_SUBDOMAINS, STREET_TILE_URL } from '@/lib/map-tiles';
import { API_URL } from '@/lib/api-base';

/* ──────────────────────────────────────────────────────────────────────────
   SVG icons for map markers — same technique as admin network page
   ────────────────────────────────────────────────────────────────────────── */
const shopSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;
const customerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>`;

function createDivIcon(L: any, color: string, svg: string, label: string, pulse = false) {
  return new L.DivIcon({
    html: `
      <div style="position:relative;">
        <div style="width:40px;height:40px;background:${color};border-radius:50%;box-shadow:0 6px 20px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;border:3px solid white;">
          ${svg}
        </div>
        ${pulse ? `<div style="position:absolute;inset:-4px;border-radius:50%;border:2px solid ${color};opacity:0.6;animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></div>` : ''}
        <div style="position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:5px;font-weight:800;font-size:10px;color:#0f172a;background:rgba(255,255,255,0.95);padding:2px 7px;border-radius:6px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.15);">
          ${label}
        </div>
      </div>
    `,
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -24],
  });
}

interface LocationData {
  queue_id: string;
  shop_id: string;
  customer_id: string | null;
  customer_name: string;
  is_walkin: boolean;
  shop: {
    name: string;
    address: string;
    latitude: number;
    longitude: number;
  };
}

interface CustomerLocation {
  latitude: number;
  longitude: number;
  accuracy?: number;
  updated_at: string;
}

interface Props {
  queueId: string;
  customerName: string;
  onClose: () => void;
}

export default function CustomerLocationModal({ queueId, customerName, onClose }: Props) {
  const { token } = useAuth();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const shopMarkerRef = useRef<any>(null);
  const customerMarkerRef = useRef<any>(null);
  const channelRef = useRef<any>(null);

  const [locationData, setLocationData] = useState<LocationData | null>(null);
  const [customerLoc, setCustomerLoc] = useState<CustomerLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);

  /* ── 1. Fetch shop + customer_id from backend ─────────────────────────── */
  const fetchLocationData = useCallback(async () => {
    if (!token) return;
    try {
      setError(null);
      const res = await fetch(`${API_URL}/owner/queue/${queueId}/location-data`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to load location data');
      }
      const data: LocationData = await res.json();
      setLocationData(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, queueId]);

  useEffect(() => { fetchLocationData(); }, [fetchLocationData]);

  /* ── 2. Init Leaflet map (same pattern as admin/network/page.tsx) ─────── */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!mapRef.current || mapInstanceRef.current) return;
    if (!locationData) return;

    const L = require('leaflet');

    const map = L.map(mapRef.current, {
      center: [locationData.shop.latitude, locationData.shop.longitude],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer(STREET_TILE_URL, {
      attribution: STREET_TILE_ATTRIBUTION,
      className: 'map-tiles',
      maxZoom: 19,
      subdomains: [...STREET_TILE_SUBDOMAINS],
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(map);

    // Shop marker — same red Leaflet pinpoint as customer map & admin fleet map
    const shopIcon = createCarwashLeafletIcon(L);
    shopMarkerRef.current = L.marker(
      [locationData.shop.latitude, locationData.shop.longitude],
      { icon: shopIcon }
    )
      .bindPopup(`<strong>${locationData.shop.name}</strong><br/>${locationData.shop.address}`)
      .addTo(map);

    mapInstanceRef.current = map;
    setTimeout(() => map.invalidateSize(), 100);

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      shopMarkerRef.current = null;
      customerMarkerRef.current = null;
    };
  }, [locationData]);

  /* ── 3. Update customer marker when customerLoc changes ──────────────── */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!mapInstanceRef.current || !locationData || !customerLoc) return;

    const L = require('leaflet');

    if (customerMarkerRef.current) {
      customerMarkerRef.current.setLatLng([customerLoc.latitude, customerLoc.longitude]);
    } else {
      const custIcon = createDivIcon(L, '#7c3aed', customerSvg, locationData.customer_name, true);
      customerMarkerRef.current = L.marker(
        [customerLoc.latitude, customerLoc.longitude],
        { icon: custIcon }
      )
        .bindPopup(`<strong>${locationData.customer_name}</strong><br/>Last updated: ${new Date(customerLoc.updated_at).toLocaleTimeString()}`)
        .addTo(mapInstanceRef.current);
    }

    // Draw/update a line between customer and shop
    if ((mapInstanceRef.current as any)._locationLine) {
      (mapInstanceRef.current as any)._locationLine.remove();
    }
    const line = L.polyline(
      [
        [customerLoc.latitude, customerLoc.longitude],
        [locationData.shop.latitude, locationData.shop.longitude],
      ],
      { color: '#7c3aed', weight: 2, opacity: 0.5, dashArray: '6 4' }
    ).addTo(mapInstanceRef.current);
    (mapInstanceRef.current as any)._locationLine = line;

    // Fit map to show both
    mapInstanceRef.current.fitBounds(
      [
        [customerLoc.latitude, customerLoc.longitude],
        [locationData.shop.latitude, locationData.shop.longitude],
      ],
      { padding: [50, 50] }
    );
  }, [customerLoc, locationData]);

  /* ── 4. Subscribe to Supabase Realtime broadcast channel ─────────────── */
  useEffect(() => {
    if (!locationData?.customer_id) return;

    const channelName = `customer-location:${locationData.customer_id}`;

    const channel = supabase
      .channel(channelName)
      .on('broadcast', { event: 'location_update' }, (payload: any) => {
        const { latitude, longitude, accuracy } = payload.payload ?? {};
        if (latitude && longitude) {
          setIsLive(true);
          setCustomerLoc({ latitude, longitude, accuracy, updated_at: new Date().toISOString() });
        }
      })
      .subscribe((status: string) => {
        console.log('[CustomerLocationModal] channel status:', status);
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [locationData?.customer_id]);

  /* ── Calculate approximate straight-line distance (km) ────────────────── */
  const getDistance = (): string | null => {
    if (!customerLoc || !locationData) return null;
    const R = 6371;
    const dLat = ((locationData.shop.latitude - customerLoc.latitude) * Math.PI) / 180;
    const dLng = ((locationData.shop.longitude - customerLoc.longitude) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((customerLoc.latitude * Math.PI) / 180) *
      Math.cos((locationData.shop.latitude * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
    const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
  };

  const dist = getDistance();
  // Rough ETA: assume 30 km/h average in city
  const etaMins = customerLoc && locationData
    ? (() => {
        const R = 6371;
        const dLat = ((locationData.shop.latitude - customerLoc.latitude) * Math.PI) / 180;
        const dLng = ((locationData.shop.longitude - customerLoc.longitude) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos((customerLoc.latitude * Math.PI) / 180) *
          Math.cos((locationData.shop.latitude * Math.PI) / 180) *
          Math.sin(dLng / 2) ** 2;
        const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return Math.ceil((km / 30) * 60);
      })()
    : null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 rounded-[2rem] border border-white/10 w-full max-w-[520px] overflow-hidden shadow-2xl flex flex-col"
        style={{ maxHeight: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-white/5 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-violet-500/20 border border-violet-500/30 flex items-center justify-center">
              <Navigation size={18} className="text-violet-400" />
            </div>
            <div>
              <div className="text-sm font-black text-white tracking-tight">Live Tracker</div>
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                {customerName}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isLive && (
              <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1.5 rounded-xl">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                <span className="text-[9px] font-black text-emerald-400 uppercase tracking-widest">Live</span>
              </div>
            )}
            <button
              onClick={onClose}
              className="w-8 h-8 bg-white/5 hover:bg-white/10 rounded-full flex items-center justify-center text-slate-400 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Stats bar */}
        {customerLoc && (
          <div className="grid grid-cols-2 gap-3 p-4 border-b border-white/5 flex-shrink-0">
            <div className="bg-violet-500/10 border border-violet-500/20 rounded-2xl p-3 text-center">
              <div className="text-lg font-black text-violet-300">{dist ?? '—'}</div>
              <div className="text-[8px] font-black text-slate-500 uppercase tracking-widest mt-0.5">Distance</div>
            </div>
            <div className="bg-teal-500/10 border border-teal-500/20 rounded-2xl p-3 text-center">
              <div className="text-lg font-black text-teal-300">{etaMins != null ? `~${etaMins} min` : '—'}</div>
              <div className="text-[8px] font-black text-slate-500 uppercase tracking-widest mt-0.5">Est. Arrival</div>
            </div>
          </div>
        )}

        {/* Map area */}
        <div className="relative flex-1" style={{ minHeight: '320px' }}>
          {/* Leaflet CSS animation for pulse */}
          <style>{`
            @keyframes ping {
              75%, 100% { transform: scale(2); opacity: 0; }
            }
            .map-tiles { filter: brightness(0.85) saturate(0.7); }
            .leaflet-container { background: #0f172a; z-index: 1; }
          `}</style>

          {loading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/90">
              <div className="relative w-12 h-12 mb-4">
                <div className="absolute inset-0 border-2 border-violet-500/20 rounded-full" />
                <div className="absolute inset-0 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
              </div>
              <div className="text-xs font-black text-slate-400 uppercase tracking-widest">Loading map data...</div>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/90 p-6">
              <AlertCircle size={32} className="text-red-400 mb-3" />
              <div className="text-sm font-bold text-red-300 text-center mb-4">{error}</div>
              <button
                onClick={fetchLocationData}
                className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-teal-400 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
              >
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          ) : (
            <>
              <div ref={mapRef} style={{ width: '100%', height: '100%', minHeight: '320px' }} />

              {/* Overlay if no live location yet */}
              {!customerLoc && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-slate-900/90 backdrop-blur-md border border-white/10 rounded-2xl px-5 py-3 text-center shadow-2xl z-[1000]">
                  <div className="flex items-center gap-2 mb-1">
                    <Radio size={14} className="text-violet-400 animate-pulse" />
                    <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">Waiting for signal</span>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    {locationData?.is_walkin
                      ? 'Walk-in customers cannot share live location.'
                      : 'Customer must open the app to broadcast location.'}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Legend */}
        {!loading && !error && (
          <div className="p-4 border-t border-white/5 flex items-center gap-4 flex-shrink-0">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-teal-500 flex-shrink-0" />
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Shop</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-violet-600 flex-shrink-0" />
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Customer</span>
            </div>
            <div className="ml-auto text-[9px] text-slate-600 font-bold uppercase tracking-widest">
              © Esri
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
