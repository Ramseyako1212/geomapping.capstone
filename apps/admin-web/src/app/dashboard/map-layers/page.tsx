"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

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
  updated_at: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export default function MapLayersPage() {
  const { token } = useAuth();
  const [pending, setPending] = useState<PendingShop[]>([]);
  const [approved, setApproved] = useState<ApprovedShop[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchMapData = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`${API_URL}/admin/maps/shops`, { 
          cache: "no-store",
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Failed to fetch map data");
        setPending(data.pending || []);
        setApproved(data.approved || []);
      } catch (err: any) {
        setError(err.message || "Failed to fetch map data");
      } finally {
        setLoading(false);
      }
    };

    if (token) fetchMapData();
  }, [token]);

  return (
    <div className="dashboard-page">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-900">Map Synchronization</h1>
      </div>

      {loading ? <p className="text-sm text-gray-500">Loading map records...</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 dashboard-grid">
        <div className="bg-white shadow-sm border border-gray-100 rounded-xl p-4">
          <h2 className="text-xl font-bold text-amber-700 mb-4">Pending Shop Markers (Admin Only)</h2>
          <div className="space-y-3">
            {pending.length === 0 ? <p className="text-sm text-gray-500">No pending registrations.</p> : null}
            {pending.map((item) => (
              <div key={item.pending_id} className="border rounded-lg p-3">
                <div className="font-semibold text-gray-900">{item.shop_name}</div>
                <div className="text-xs text-gray-500">{item.shop_address}</div>
                <div className="text-xs text-gray-500">
                  {item.latitude}, {item.longitude}
                </div>
                <div className="text-xs text-amber-700 uppercase font-bold mt-1">{item.status}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white shadow-sm border border-gray-100 rounded-xl p-4">
          <h2 className="text-xl font-bold text-green-700 mb-4">Approved Shop Markers (Admin + User Map)</h2>
          <div className="space-y-3">
            {approved.length === 0 ? <p className="text-sm text-gray-500">No approved shops yet.</p> : null}
            {approved.map((item) => (
              <div key={item.shop_id} className="border rounded-lg p-3">
                <div className="font-semibold text-gray-900">{item.shop_name}</div>
                <div className="text-xs text-gray-500">{item.shop_address}</div>
                <div className="text-xs text-gray-500">
                  {item.latitude}, {item.longitude}
                </div>
                <div className="text-xs text-green-700 uppercase font-bold mt-1">approved</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
