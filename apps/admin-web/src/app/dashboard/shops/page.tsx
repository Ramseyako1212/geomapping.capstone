"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Store, Layers, Search, RefreshCw, X, ChevronRight, CheckCircle2, Clock } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

interface ServiceTier {
  price: number;
  duration_minutes: number;
  enabled: boolean;
}

interface ServiceItem {
  service_id: string;
  service_name: string;
  service_description: string;
  description: string;
  inclusions: string[];
  tiers?: {
    small: ServiceTier;
    medium: ServiceTier;
    big: ServiceTier;
  };
  price_small?: number;
  price_medium?: number;
  price_big?: number;
  duration_small?: number;
  duration_medium?: number;
  duration_big?: number;
  price: number;
  estimated_duration_minutes: number;
  is_active: boolean;
  reward_points?: number;
}

interface ShopItem {
  shop_id: string;
  shop_name: string;
  shop_address: string;
  contact_number: string;
  created_at: string;
  services: ServiceItem[];
}

export default function ShopsPage() {
  const { token } = useAuth();
  const [shops, setShops] = useState<ShopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedShop, setSelectedShop] = useState<ShopItem | null>(null);

  const fetchShops = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const response = await apiFetch("/admin/shops", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const res = await response.json();
      if (res.success && Array.isArray(res.shops)) {
        setShops(res.shops);
      }
    } catch (err) {
      console.error("Failed to fetch shops:", err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchShops();
  }, [fetchShops]);

  const filteredShops = shops.filter((s) =>
    s.shop_name.toLowerCase().includes(search.toLowerCase()) ||
    s.shop_address.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="dashboard-page p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 dashboard-page-header">
        <div>
          <div className="flex items-center gap-2 text-teal-700 mb-1">
            <Store className="w-4 h-4" />
            <span className="text-[10px] font-extrabold tracking-[0.25em] uppercase">Shop Catalog Directory</span>
          </div>
          <h1 className="dashboard-title">
            Car Wash Service Catalogs
          </h1>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Review service offerings, vehicle size categories (Small, Medium, Big), and inclusions across registered shops.
          </p>
        </div>
        <button
          onClick={fetchShops}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-teal-800 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 disabled:opacity-50 transition-colors shadow-xs"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by shop name or location..."
          className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none transition-all shadow-xs"
        />
      </div>

      {/* Shops Table */}
      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead>
              <tr>
                <th className="dashboard-table-head">Car Wash Shop</th>
                <th className="dashboard-table-head">Address & Location</th>
                <th className="dashboard-table-head">Contact</th>
                <th className="dashboard-table-head text-center">Services Offered</th>
                <th className="dashboard-table-head text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-gray-400" />
                    Loading shops and catalogs...
                  </td>
                </tr>
              ) : filteredShops.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic">
                    No shops found matching your search.
                  </td>
                </tr>
              ) : (
                filteredShops.map((shop) => (
                  <tr key={shop.shop_id} className="hover:bg-gray-50/70 transition-colors">
                    <td className="px-6 py-4 font-semibold text-gray-900 flex items-center gap-2.5">
                      <Store className="w-4 h-4 text-teal-700 flex-shrink-0" />
                      <span>{shop.shop_name}</span>
                    </td>
                    <td className="px-6 py-4 text-gray-600 max-w-xs truncate">
                      {shop.shop_address || "—"}
                    </td>
                    <td className="px-6 py-4 text-gray-600 font-mono text-xs">
                      {shop.contact_number || "—"}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-800 border border-gray-200">
                        {shop.services?.length || 0} services
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => setSelectedShop(shop)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        View Catalog
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Catalog Modal */}
      {selectedShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50/80">
              <div>
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Store className="w-5 h-5 text-teal-700" />
                  {selectedShop.shop_name}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">{selectedShop.shop_address}</p>
              </div>
              <button
                onClick={() => setSelectedShop(null)}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 divide-y divide-gray-100">
              {selectedShop.services?.length === 0 ? (
                <p className="text-sm text-gray-400 italic text-center py-8">
                  No services configured for this shop yet.
                </p>
              ) : (
                selectedShop.services.map((svc) => {
                  const sPrice = svc.price_small ?? svc.tiers?.small?.price ?? svc.price;
                  const mPrice = svc.price_medium ?? svc.tiers?.medium?.price ?? svc.price;
                  const bPrice = svc.price_big ?? svc.tiers?.big?.price ?? svc.price;

                  const sDur = svc.duration_small ?? svc.tiers?.small?.duration_minutes ?? svc.estimated_duration_minutes;
                  const mDur = svc.duration_medium ?? svc.tiers?.medium?.duration_minutes ?? svc.estimated_duration_minutes;
                  const bDur = svc.duration_big ?? svc.tiers?.big?.duration_minutes ?? (svc.estimated_duration_minutes + 15);

                  return (
                    <div key={svc.service_id} className="pt-4 first:pt-0 space-y-3">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold text-gray-900">{svc.service_name}</h3>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                svc.is_active
                                  ? "bg-green-50 text-green-700 border-green-200"
                                  : "bg-gray-100 text-gray-600 border-gray-200"
                              }`}
                            >
                              {svc.is_active ? "Active" : "Inactive"}
                            </span>
                          </div>
                          {svc.description && (
                            <p className="text-xs text-gray-500 mt-1">{svc.description}</p>
                          )}
                        </div>
                      </div>

                      {/* Inclusions */}
                      {svc.inclusions && svc.inclusions.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                            Service Inclusions:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {svc.inclusions.map((inc, i) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-md"
                              >
                                <CheckCircle2 className="w-3 h-3 text-teal-600 flex-shrink-0" />
                                {inc}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Vehicle Size Breakdown */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                        <div className="p-2.5 rounded-lg border border-gray-200 bg-gray-50/50">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-600">
                            Small Vehicle
                          </div>
                          <div className="text-xs text-gray-400">Hatchback / Compact</div>
                          <div className="mt-1 text-sm font-bold text-gray-900">₱{sPrice}</div>
                          <div className="text-[11px] text-gray-500 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-gray-400" />
                            {sDur} mins
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg border border-teal-200 bg-teal-50/30">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                            Medium Vehicle
                          </div>
                          <div className="text-xs text-gray-400">Sedan / Crossover</div>
                          <div className="mt-1 text-sm font-bold text-gray-900">₱{mPrice}</div>
                          <div className="text-[11px] text-gray-500 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-teal-600" />
                            {mDur} mins
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg border border-gray-200 bg-gray-50/50">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-600">
                            Big Vehicle
                          </div>
                          <div className="text-xs text-gray-400">SUV / Pickup / Van</div>
                          <div className="mt-1 text-sm font-bold text-gray-900">₱{bPrice}</div>
                          <div className="text-[11px] text-gray-500 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-gray-400" />
                            {bDur} mins
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 bg-gray-50 border-t border-gray-200 text-right">
              <button
                onClick={() => setSelectedShop(null)}
                className="px-4 py-2 text-sm font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
