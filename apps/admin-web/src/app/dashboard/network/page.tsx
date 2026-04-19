"use client";

import { Navigation, Zap, Droplets, Coins } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

// Helper function to create custom pins
const createIcon = (color: string, svg: string, label: string) => {
  return new L.DivIcon({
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
};

const carSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;
const dropletSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"></path></svg>`;
const coinSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg>`;

export default function NetworkPage() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const center: [number, number] = [10.69, 122.95]; 

  const carwashes = [
    { id: 1, pos: [10.6765, 122.9509] as [number, number], name: "SASE CARWASH", owner: "James Rivera", area: "Bacolod City Area" },
    { id: 2, pos: [10.7431, 122.9736] as [number, number], name: "AQUA SHINE", owner: "Maria Cruz", area: "Talisay Area" },
    { id: 3, pos: [10.6400, 122.9300] as [number, number], name: "NEGROS AUTO SPA", owner: "Juan Dela Cruz", area: "Bago City" },
    { id: 4, pos: [10.7800, 122.9800] as [number, number], name: "SILAY DETAILING", owner: "Peter Santos", area: "Silay City" },
    { id: 5, pos: [10.6000, 122.9100] as [number, number], name: "BAGO WASH", owner: "Rina Garcia", area: "Pulantubig Area" },
  ];

  const peeStations = [
    { id: 1, pos: [10.6850, 122.9550] as [number, number], name: "PS-DOWNTOWN", area: "Downtown Bacolod", status: "Active" },
    { id: 2, pos: [10.7300, 122.9650] as [number, number], name: "PS-TERMINAL", area: "North Terminal", status: "Active" },
    { id: 3, pos: [10.6500, 122.9400] as [number, number], name: "PS-MARKET", area: "Public Market", status: "Needs Service" },
    { id: 4, pos: [10.7600, 122.9750] as [number, number], name: "PS-PLAZA", area: "Silay Plaza", status: "Active" },
    { id: 5, pos: [10.6100, 122.9200] as [number, number], name: "PS-HIGHWAY", area: "Bago Highway", status: "Active" },
  ];

  const pesoVendos = [
    { id: 1, pos: [10.6950, 122.9450] as [number, number], name: "PV-MAIN ST", area: "Main Street", revenue: "₱4,500" },
    { id: 2, pos: [10.7200, 122.9550] as [number, number], name: "PV-WEST HUB", area: "West Hub", revenue: "₱2,100" },
    { id: 3, pos: [10.6600, 122.9350] as [number, number], name: "PV-EAST MALL", area: "East Mall", revenue: "₱6,200" },
    { id: 4, pos: [10.7500, 122.9850] as [number, number], name: "PV-SOUTH BLVD", area: "South Blvd", revenue: "₱3,800" },
    { id: 5, pos: [10.6200, 122.9150] as [number, number], name: "PV-NORTH AVE", area: "North Ave", revenue: "₱5,100" },
  ];

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    const map = L.map(mapRef.current, {
      center,
      zoom: 11,
      zoomControl: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      className: "map-tiles"
    }).addTo(map);

    carwashes.forEach(node => {
      const icon = createIcon("#2563eb", carSvg, node.name);
      L.marker(node.pos, { icon })
        .bindPopup(`<strong>${node.name}</strong><br/>Owner: ${node.owner}`)
        .addTo(map);
    });

    peeStations.forEach(node => {
      const icon = createIcon("#f59e0b", dropletSvg, node.name);
      L.marker(node.pos, { icon })
        .bindPopup(`<strong>${node.name}</strong><br/>Status: ${node.status}`)
        .addTo(map);
    });

    pesoVendos.forEach(node => {
      const icon = createIcon("#16a34a", coinSvg, node.name);
      L.marker(node.pos, { icon })
        .bindPopup(`<strong>${node.name}</strong><br/>Revenue: ${node.revenue}`)
        .addTo(map);
    });

    mapInstanceRef.current = map;

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const allNodes = [
    ...carwashes.map(n => ({...n, type: 'carwash', color: 'bg-blue-600', icon: Zap})),
    ...peeStations.map(n => ({...n, type: 'pee-station', color: 'bg-amber-500', icon: Droplets})),
    ...pesoVendos.map(n => ({...n, type: 'peso-vendo', color: 'bg-green-600', icon: Coins}))
  ].filter(n => n.name.toLowerCase().includes(searchQuery.toLowerCase()) || n.area.toLowerCase().includes(searchQuery.toLowerCase()));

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
            <span className="font-semibold text-xs">SYNC: 15 NODES</span>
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
                  <span className="text-[11px] font-bold text-gray-700">Carwash Owners (5)</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center shadow-md">
                    <Droplets className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-700">Pee Stations (5)</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center shadow-md">
                    <Coins className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-[11px] font-bold text-gray-700">Peso Vendos (5)</span>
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

          <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar min-h-0">
            {allNodes.map((node) => (
              <div key={`${node.type}-${node.id}`} className="p-4 rounded-xl border border-gray-100 hover:border-blue-100 hover:bg-blue-50/30 transition-all group cursor-pointer">
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-xl ${node.color} flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/10`}>
                    <node.icon className="w-6 h-6 text-white" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="font-bold text-gray-900 text-sm leading-none">{node.name}</h4>
                      <div className="flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                        <span className="text-[10px] font-black text-green-600 uppercase">Online</span>
                      </div>
                    </div>
                    <div className="text-[10px] font-bold text-blue-600 uppercase tracking-widest mb-1.5 leading-none">
                      {node.type === 'carwash' ? `OWNER: ${node.owner}` : node.type === 'pee-station' ? `URINAL INFRASTRUCTURE` : `PESO VENDO HUB`}
                    </div>
                    <div className="flex items-center gap-1.5 text-gray-400">
                      <Navigation className="w-3 h-3" />
                      <span className="text-[10px] font-bold uppercase">{node.area}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}