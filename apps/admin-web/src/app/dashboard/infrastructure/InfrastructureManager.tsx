"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Droplets,
  Coins,
  Plus,
  Search,
  MapPin,
  Trash2,
  Edit3,
  Loader2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export type ServiceMode = "restroom" | "vendo";

type InfraNode = {
  layer_id: string;
  layer_type: "public_restroom" | "peso_vendo" | "fuel_station" | "atm" | "convenience_store";
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  notes: string | null;
  is_active: boolean;
  created_at: string;
};

const MODE_CONFIG: Record<
  ServiceMode,
  {
    title: string;
    eyebrow: string;
    subtitle: string;
    layerType: InfraNode["layer_type"];
    addLabel: string;
    searchPlaceholder: string;
    emptyLabel: string;
    HeaderIcon: LucideIcon;
    nodeLabel: string;
  }
> = {
  restroom: {
    title: "Public Restrooms",
    eyebrow: "Restroom map layer active",
    subtitle: "Restrooms shown on the customer & fleet map",
    layerType: "public_restroom",
    addLabel: "Add Restroom",
    searchPlaceholder: "Search restrooms…",
    emptyLabel: "No public restrooms on the map yet",
    HeaderIcon: Droplets,
    nodeLabel: "Public restroom",
  },
  vendo: {
    title: "Vendo Machines",
    eyebrow: "Vendo map layer active",
    subtitle: "Coin / prepaid kiosks shown on the fleet map",
    layerType: "peso_vendo",
    addLabel: "Add Vendo Machine",
    searchPlaceholder: "Search vendo machines…",
    emptyLabel: "No vendo machines on the map yet",
    HeaderIcon: Coins,
    nodeLabel: "Vendo machine",
  },
};

type Props = {
  mode: ServiceMode;
  showTabs?: boolean;
  onModeChange?: (mode: ServiceMode) => void;
};

export default function InfrastructureManager({ mode, showTabs, onModeChange }: Props) {
  const config = MODE_CONFIG[mode];
  const HeaderIcon = config.HeaderIcon;

  const { token, user } = useAuth();
  const [nodes, setNodes] = useState<InfraNode[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentNode, setCurrentNode] = useState<Partial<InfraNode>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

  const fetchNodes = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/admin/infrastructure`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) {
        setNodes(data.data);
      } else {
        setError("Failed to load nodes.");
      }
    } catch {
      setError("Network unreachable.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchNodes();
  }, [token]);

  useEffect(() => {
    setSearchQuery("");
    setError(null);
  }, [mode]);

  const filteredNodes = useMemo(() => {
    return nodes.filter((node) => {
      const matchesType = node.layer_type === config.layerType;
      const matchesSearch =
        node.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        node.address.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesType && matchesSearch;
    });
  }, [nodes, searchQuery, config.layerType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const method = isEditing ? "PATCH" : "POST";
      const url = isEditing
        ? `${API_URL}/admin/infrastructure/${currentNode.layer_id}`
        : `${API_URL}/admin/infrastructure`;

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...currentNode,
          layer_type: config.layerType,
          admin_user_id: user?.user_id,
        }),
      });

      const data = await response.json();
      if (data.success) {
        setIsModalOpen(false);
        fetchNodes();
      } else {
        alert(data.error || "Operation failed.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      alert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(`Remove this ${config.nodeLabel.toLowerCase()} from the map?`)) return;
    try {
      const response = await fetch(`${API_URL}/admin/infrastructure/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) fetchNodes();
    } catch {
      alert("Delete failed.");
    }
  };

  const openAddModal = () => {
    setIsEditing(false);
    setCurrentNode({
      layer_type: config.layerType,
      is_active: true,
      name: "",
      address: "",
      latitude: 10.69,
      longitude: 122.95,
      notes: "",
    });
    setIsModalOpen(true);
  };

  const openEditModal = (node: InfraNode) => {
    setIsEditing(true);
    setCurrentNode(node);
    setIsModalOpen(true);
  };

  const isRestroom = mode === "restroom";

  return (
    <div className="dashboard-page animate-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 dashboard-page-header">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <HeaderIcon size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">
              {showTabs ? "Map layer nodes" : config.eyebrow}
            </span>
          </div>
          <h1 className="dashboard-title">{showTabs ? "Map Nodes" : config.title}</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            {showTabs ? "Public restrooms & vendo machines on the fleet map" : config.subtitle}
          </p>
          {showTabs ? (
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => onModeChange?.("restroom")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                  mode === "restroom"
                    ? "bg-cyan-600 text-white shadow-lg shadow-cyan-600/30"
                    : "bg-white/5 text-white/50 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Droplets size={14} />
                Public Restrooms
              </button>
              <button
                type="button"
                onClick={() => onModeChange?.("vendo")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                  mode === "vendo"
                    ? "bg-amber-600 text-white shadow-lg shadow-amber-600/30"
                    : "bg-white/5 text-white/50 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Coins size={14} />
                Vendo Machines
              </button>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="bg-white text-teal-900 px-6 py-3 rounded-2xl font-black text-xs tracking-widest uppercase hover:scale-105 transition-all active:scale-95 flex items-center gap-2 shadow-xl shadow-teal-500/20 shrink-0"
        >
          <Plus size={16} strokeWidth={3} />
          {config.addLabel}
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
        <div className="flex items-center gap-2 dashboard-card glass-card shrink-0">
          <span
            className={`w-2 h-2 rounded-full ${isRestroom ? "bg-cyan-400" : "bg-amber-400"}`}
          />
          <span className="text-[10px] font-black text-white/70 uppercase tracking-wider">
            {filteredNodes.length} on map
          </span>
        </div>
        <div className="relative flex-1 w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20" size={16} />
          <input
            type="text"
            placeholder={config.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 pl-11 pr-4 text-sm font-bold placeholder:text-white/10 focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition-all"
          />
        </div>
      </div>

      {error ? (
        <p className="text-xs text-red-400 font-bold">{error}</p>
      ) : null}

      {isLoading ? (
        <div className="dashboard-empty opacity-40">
          <Loader2 className="w-10 h-10 animate-spin text-teal-500" />
          <span className="text-[10px] font-black tracking-[0.3em] uppercase">Loading…</span>
        </div>
      ) : filteredNodes.length === 0 ? (
        <div className="dashboard-empty glass-card text-center space-y-3 opacity-50">
          <HeaderIcon size={48} className="mx-auto text-teal-500/30" />
          <p className="text-[10px] font-black tracking-[0.2em] uppercase">{config.emptyLabel}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 dashboard-grid">
          {filteredNodes.map((node) => (
            <div
              key={node.layer_id}
              className="glass-card dashboard-card group hover:bg-white/5 transition-all relative overflow-hidden"
            >
              <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1.5 z-10">
                <button
                  type="button"
                  onClick={() => openEditModal(node)}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white text-white hover:text-teal-900 flex items-center justify-center transition-all"
                >
                  <Edit3 size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(node.layer_id)}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-red-500 text-white flex items-center justify-center transition-all"
                >
                  <Trash2 size={14} />
                </button>
              </div>

              <div className="flex items-start gap-3 mb-3">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    isRestroom ? "bg-cyan-600" : "bg-amber-600"
                  }`}
                >
                  <HeaderIcon className="w-5 h-5 text-white" />
                </div>
                <div className="flex-1 min-w-0 pr-8">
                  <h3 className="text-base font-black italic tracking-tight uppercase truncate group-hover:text-teal-400 transition-colors">
                    {node.name}
                  </h3>
                  <div className="flex items-center gap-1.5 text-[9px] font-bold text-white/35 uppercase mt-0.5">
                    <MapPin size={10} />
                    <span className="truncate">{node.address}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/5 pt-3 text-[10px] font-black">
                <div className="flex justify-between items-center">
                  <span className="text-white/25 tracking-widest uppercase">Coordinates</span>
                  <span className="text-teal-400">
                    {node.latitude.toFixed(5)}, {node.longitude.toFixed(5)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-white/25 tracking-widest uppercase">Status</span>
                  <span className={node.is_active ? "text-green-400" : "text-red-400"}>
                    {node.is_active ? "Active" : "Offline"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-teal-950/80 backdrop-blur-xl"
            onClick={() => setIsModalOpen(false)}
            aria-hidden
          />
          <div className="relative glass-card w-full max-w-lg overflow-hidden animate-in">
            <div className="dashboard-card border-b border-white/5 flex items-center justify-between bg-white/5">
              <div>
                <h2 className="text-lg font-black italic uppercase tracking-tight">
                  {isEditing ? `Edit ${config.nodeLabel}` : config.addLabel}
                </h2>
                <p className="text-[9px] font-black text-teal-400 tracking-widest uppercase">
                  Appears on fleet map
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-white/30 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="dashboard-card space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
                  Name
                </label>
                <input
                  required
                  value={currentNode.name}
                  onChange={(e) => setCurrentNode({ ...currentNode, name: e.target.value })}
                  placeholder={isRestroom ? "e.g. Plaza Comfort Room" : "e.g. Corner Piso Vendo"}
                  className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
                  Address
                </label>
                <input
                  required
                  value={currentNode.address}
                  onChange={(e) => setCurrentNode({ ...currentNode, address: e.target.value })}
                  className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
                    Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={currentNode.latitude}
                    onChange={(e) =>
                      setCurrentNode({ ...currentNode, latitude: parseFloat(e.target.value) })
                    }
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
                    Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={currentNode.longitude}
                    onChange={(e) =>
                      setCurrentNode({ ...currentNode, longitude: parseFloat(e.target.value) })
                    }
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
                  Notes
                </label>
                <textarea
                  value={currentNode.notes || ""}
                  onChange={(e) => setCurrentNode({ ...currentNode, notes: e.target.value })}
                  rows={2}
                  className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/5">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-teal-500"
                    checked={currentNode.is_active}
                    onChange={(e) =>
                      setCurrentNode({ ...currentNode, is_active: e.target.checked })
                    }
                  />
                  <span className="text-[10px] font-black tracking-widest uppercase text-white/50">
                    Show on map
                  </span>
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 rounded-xl font-black text-[10px] tracking-widest uppercase hover:bg-white/5"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="bg-white text-teal-900 px-5 py-2 rounded-xl font-black text-[10px] tracking-widest uppercase disabled:opacity-50"
                  >
                    {isSubmitting ? "Saving…" : "Save"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
