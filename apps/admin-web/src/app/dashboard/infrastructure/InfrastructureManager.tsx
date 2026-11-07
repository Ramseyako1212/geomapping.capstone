"use client";

import { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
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
  Clock,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import InfraPhotoGallery from "@/components/InfraPhotoGallery";
import { apiFetch } from "@/lib/api";

export type ServiceMode = "restroom" | "vendo";

type InfraNode = {
  layer_id: string;
  layer_type: "public_restroom" | "peso_vendo" | "fuel_station" | "atm" | "convenience_store";
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  operating_hours?: string | null;
  notes: string | null;
  photo_url: string | null;
  photo_urls?: string[];
  is_active: boolean;
  created_at: string;
};

const MODE_CONFIG: Record<
  ServiceMode,
  {
    title: string;
    eyebrow: string;
    subtitle: string;
    layerType: "public_restroom" | "peso_vendo";
    addLabel: string;
    searchPlaceholder: string;
    emptyLabel: string;
    HeaderIcon: LucideIcon;
    nodeLabel: string;
    photoHint: string;
  }
> = {
  restroom: {
    title: "Public Restrooms",
    eyebrow: "Restroom map layer active",
    subtitle: "Restrooms shown on the customer & facilities map",
    layerType: "public_restroom",
    addLabel: "Add Restroom",
    searchPlaceholder: "Search restrooms…",
    emptyLabel: "No public restrooms on the map yet",
    HeaderIcon: Droplets,
    nodeLabel: "Public restroom",
    photoHint: "Upload a clear photo of the restroom entrance or facility",
  },
  vendo: {
    title: "Vendo Machines",
    eyebrow: "Vendo map layer active",
    subtitle: "Coin / prepaid kiosks shown on the facilities map",
    layerType: "peso_vendo",
    addLabel: "Add Vendo Machine",
    searchPlaceholder: "Search vendo machines…",
    emptyLabel: "No vendo machines on the map yet",
    HeaderIcon: Coins,
    nodeLabel: "Vendo machine",
    photoHint: "Upload a clear photo of the peso vendo machine",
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
  const [galleryPhotoUrls, setGalleryPhotoUrls] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<{ name: string; lat: number; lng: number } | null>(
    null
  );
  const [portalReady, setPortalReady] = useState(false);

  const longitudeLooksOff =
    Number.isFinite(currentNode.longitude) && (currentNode.longitude as number) > 123.05;

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isModalOpen]);

  const fetchNodes = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiFetch("/admin/infrastructure", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) {
        setNodes(data.data);
      } else {
        setError(data.error || "Failed to load nodes.");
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

  const nodePhotoUrls = (node: InfraNode): string[] => {
    if (node.photo_urls?.length) return node.photo_urls;
    if (node.photo_url) return [node.photo_url];
    return [];
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsSubmitting(true);
    try {
      const method = isEditing ? "PATCH" : "POST";
      const path = isEditing
        ? `/admin/infrastructure/${currentNode.layer_id}`
        : "/admin/infrastructure";

      const payload = {
        name: currentNode.name,
        address: currentNode.address,
        latitude: currentNode.latitude,
        longitude: currentNode.longitude,
        operating_hours: currentNode.operating_hours?.trim() || null,
        notes: currentNode.notes || null,
        photo_urls: galleryPhotoUrls,
        photo_url: galleryPhotoUrls[0] ?? null,
        is_active: currentNode.is_active ?? true,
        layer_type: config.layerType,
        ...(isEditing ? {} : { admin_user_id: user?.user_id }),
      };

      const response = await apiFetch(path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (data.success) {
        const lat = Number(currentNode.latitude);
        const lng = Number(currentNode.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          setSaveNotice({
            name: currentNode.name || config.nodeLabel,
            lat,
            lng,
          });
        }
        setIsModalOpen(false);
        setGalleryPhotoUrls([]);
        fetchNodes();
      } else {
        setFormError(data.error || "Operation failed.");
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Network error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(`Remove this ${config.nodeLabel.toLowerCase()} from the map?`)) return;
    try {
      const response = await apiFetch(`/admin/infrastructure/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) fetchNodes();
      else alert(data.error || "Delete failed.");
    } catch {
      alert("Delete failed.");
    }
  };

  const openAddModal = () => {
    setIsEditing(false);
    setFormError(null);
    setGalleryPhotoUrls([]);
    setCurrentNode({
      layer_type: config.layerType,
      is_active: true,
      name: "",
      address: "",
      latitude: 10.6765,
      longitude: 122.9509,
      operating_hours: config.layerType === "peso_vendo" ? "24/7 (Always Open)" : "6:00 AM - 9:00 PM",
      notes: "",
      photo_url: null,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (node: InfraNode) => {
    setIsEditing(true);
    setFormError(null);
    setGalleryPhotoUrls(nodePhotoUrls(node));
    setCurrentNode(node);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setGalleryPhotoUrls([]);
    setFormError(null);
  };

  const isRestroom = mode === "restroom";

  return (
    <div className="dashboard-page animate-in w-full flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 dashboard-page-header">
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-3 text-teal-400">
            <HeaderIcon size={16} className="animate-pulse shrink-0" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">
              {showTabs ? "Add-on map layers" : config.eyebrow}
            </span>
          </div>
          <h1 className="dashboard-title">{showTabs ? "Add-on Map Layers" : config.title}</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">
            {showTabs ? "Public restrooms & vendo machines on the facilities map" : config.subtitle}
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
          className="bg-white text-teal-900 px-6 py-3 rounded-2xl font-black text-xs tracking-widest uppercase hover:scale-105 transition-all active:scale-95 flex items-center gap-2 shadow-xl shadow-teal-500/20 shrink-0 self-start sm:self-auto"
        >
          <Plus size={16} strokeWidth={3} />
          {config.addLabel}
        </button>
      </div>

      <div className="glass-card w-full p-3 sm:p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="flex items-center gap-2 shrink-0 px-1">
          <span
            className={`w-2 h-2 rounded-full ${isRestroom ? "bg-cyan-400" : "bg-amber-400"}`}
          />
          <span className="text-[10px] font-black text-white/70 uppercase tracking-wider whitespace-nowrap">
            {filteredNodes.length} on map
          </span>
        </div>
        <div className="relative flex-1 w-full min-w-0 max-w-none">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 pointer-events-none" size={16} />
          <input
            type="text"
            placeholder={config.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-11 pr-4 text-sm font-bold placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all"
          />
        </div>
      </div>

      {saveNotice ? (
        <div className="glass-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-teal-500/30">
          <p className="text-xs font-bold text-white/80">
            <span className="text-teal-400">{saveNotice.name}</span> saved. Open Facilities to see the
            pin — the map zooms to all active nodes automatically.
          </p>
          <div className="flex gap-2 shrink-0">
            <Link
              href={`/dashboard/network?lat=${saveNotice.lat}&lng=${saveNotice.lng}`}
              className="bg-white text-teal-900 px-4 py-2 rounded-xl font-black text-[10px] tracking-widest uppercase"
            >
              View on Facilities
            </Link>
            <button
              type="button"
              onClick={() => setSaveNotice(null)}
              className="px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest text-white/50 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p className="text-xs text-red-400 font-bold">{error}</p> : null}

      {isLoading ? (
        <div className="dashboard-empty opacity-40">
          <Loader2 className="w-10 h-10 animate-spin text-teal-500" />
          <span className="text-[10px] font-black tracking-[0.3em] uppercase">Loading…</span>
        </div>
      ) : filteredNodes.length === 0 ? (
        <div className="dashboard-empty glass-card text-center space-y-3 opacity-50 w-full">
          <HeaderIcon size={48} className="mx-auto text-teal-500/30" />
          <p className="text-[10px] font-black tracking-[0.2em] uppercase">{config.emptyLabel}</p>
          <button
            type="button"
            onClick={openAddModal}
            className="text-teal-400 text-[10px] font-black uppercase tracking-widest hover:underline"
          >
            {config.addLabel}
          </button>
        </div>
      ) : (
        <div className="infra-nodes-grid">
          {filteredNodes.map((node) => (
            <article
              key={node.layer_id}
              className="infra-node-card glass-card overflow-hidden group hover:bg-white/5 transition-all relative flex flex-col"
            >
              <div className="relative h-28 bg-white/5 shrink-0">
                {nodePhotoUrls(node).length > 0 ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={nodePhotoUrls(node)[0]}
                      alt={node.name}
                      className="w-full h-full object-cover"
                    />
                    {nodePhotoUrls(node).length > 1 ? (
                      <span className="absolute bottom-2 left-2 text-[9px] font-black bg-black/60 text-white px-2 py-0.5 rounded-full">
                        {nodePhotoUrls(node).length} photos
                      </span>
                    ) : null}
                  </>
                ) : (
                  <div
                    className={`w-full h-full flex flex-col items-center justify-center gap-2 ${
                      isRestroom ? "bg-cyan-950/40" : "bg-amber-950/40"
                    }`}
                  >
                    <HeaderIcon className="w-8 h-8 text-white/20" />
                    <span className="text-[8px] font-black text-white/25 uppercase tracking-widest">
                      No photo
                    </span>
                  </div>
                )}
                <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1.5 z-10">
                  <button
                    type="button"
                    onClick={() => openEditModal(node)}
                    className="w-8 h-8 rounded-lg bg-black/50 hover:bg-white text-white hover:text-teal-900 flex items-center justify-center transition-all backdrop-blur-sm"
                    aria-label="Edit"
                  >
                    <Edit3 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(node.layer_id)}
                    className="w-8 h-8 rounded-lg bg-black/50 hover:bg-red-500 text-white flex items-center justify-center transition-all backdrop-blur-sm"
                    aria-label="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="p-3 flex-1 flex flex-col gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isRestroom ? "bg-cyan-600" : "bg-amber-600"
                    }`}
                  >
                    <HeaderIcon className="w-4 h-4 text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-xs font-black italic tracking-tight uppercase leading-tight truncate group-hover:text-teal-400 transition-colors">
                      {node.name}
                    </h3>
                    <div className="flex items-center gap-1 text-[8px] font-bold text-white/40 uppercase mt-1">
                      <MapPin size={9} className="shrink-0" />
                      <span className="truncate">{node.address}</span>
                    </div>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-2 gap-y-2 border-t border-white/5 pt-3 text-[9px] font-black">
                  {node.operating_hours ? (
                    <div className="col-span-2 bg-teal-500/10 border border-teal-500/20 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                      <Clock size={11} className="text-teal-400 shrink-0" />
                      <span className="text-teal-300 font-mono text-[9px] truncate">
                        Hours: {node.operating_hours}
                      </span>
                    </div>
                  ) : null}
                  <div className="col-span-2">
                    <dt className="text-white/30 tracking-widest uppercase text-[8px]">Coordinates</dt>
                    <dd className="text-teal-400 font-mono text-[10px] mt-0.5 leading-tight">
                      {node.latitude.toFixed(5)}, {node.longitude.toFixed(5)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-white/30 tracking-widest uppercase text-[8px]">Status</dt>
                    <dd
                      className={`mt-0.5 font-black ${
                        node.is_active ? "text-green-400" : "text-red-400"
                      }`}
                    >
                      {node.is_active ? "Active" : "Offline"}
                    </dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-white/30 tracking-widest uppercase text-[8px]">Type</dt>
                    <dd className="mt-0.5 text-white/50 uppercase text-[8px]">
                      {isRestroom ? "Restroom" : "Vendo"}
                    </dd>
                  </div>
                </dl>
              </div>
            </article>
          ))}
        </div>
      )}

      {portalReady && isModalOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6"
              role="dialog"
              aria-modal="true"
              aria-labelledby="infra-modal-title"
            >
              <div
                className="absolute inset-0 bg-teal-950/85 backdrop-blur-md"
                onClick={closeModal}
                aria-hidden
              />
              <div className="relative glass-card infra-modal-panel w-full max-w-lg shadow-2xl">
                <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-white/10 flex items-center justify-between bg-white/5 shrink-0">
                  <div className="min-w-0 pr-4">
                    <h2
                      id="infra-modal-title"
                      className="text-base sm:text-lg font-black italic uppercase tracking-tight"
                    >
                      {isEditing ? `Edit ${config.nodeLabel}` : config.addLabel}
                    </h2>
                    <p className="text-[9px] font-black text-teal-400 tracking-widest uppercase mt-0.5">
                      Appears on facilities map
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="text-white/40 hover:text-white shrink-0 p-2 rounded-lg hover:bg-white/10"
                    aria-label="Close"
                  >
                    <X size={20} />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
                  <div className="infra-modal-body px-4 py-4 sm:px-5 space-y-4">
                    <InfraPhotoGallery
                      photos={galleryPhotoUrls}
                      onChange={setGalleryPhotoUrls}
                      layerType={config.layerType}
                      token={token}
                      hint={config.photoHint}
                    />

                    <div className="space-y-2">
                <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
                  Name
                </label>
                <input
                  required
                  value={currentNode.name ?? ""}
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
                  value={currentNode.address ?? ""}
                  onChange={(e) => setCurrentNode({ ...currentNode, address: e.target.value })}
                  className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-teal-400" />
                    Operating Hours
                  </label>
                  <span className="text-[10px] text-teal-400/80 font-mono">
                    Shown on live map & preview
                  </span>
                </div>
                <input
                  value={currentNode.operating_hours ?? ""}
                  onChange={(e) => setCurrentNode({ ...currentNode, operating_hours: e.target.value })}
                  placeholder={isRestroom ? "e.g. 6:00 AM - 9:00 PM or 24/7" : "e.g. 24/7 (Always Open)"}
                  className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    "24/7 (Always Open)",
                    "6:00 AM - 9:00 PM",
                    "6:00 AM - 10:00 PM",
                    "7:00 AM - 8:00 PM",
                    "8:00 AM - 6:00 PM",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCurrentNode({ ...currentNode, operating_hours: preset })}
                      className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/5 hover:bg-teal-500/20 text-white/60 hover:text-teal-300 border border-white/5 transition-all"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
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
                    value={currentNode.latitude ?? ""}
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
                    value={currentNode.longitude ?? ""}
                    onChange={(e) =>
                      setCurrentNode({ ...currentNode, longitude: parseFloat(e.target.value) })
                    }
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-2.5 px-4 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                  />
                </div>
              </div>
              <p className="text-[9px] text-white/40 font-bold leading-relaxed">
                Negros Occidental is usually around 10.5–10.8°N and 122.8–123.0°E. If the pin is
                missing on Facilities map, use longitude 122.x (not 123.x by mistake) or open Facilities and
                click the pin in the sidebar list.
              </p>
              {longitudeLooksOff ? (
                <p className="text-[9px] text-amber-400 font-bold">
                  Longitude looks far east ({currentNode.longitude}). Many carwashes use ~122.95°E —
                  double-check before saving.
                </p>
              ) : null}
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

                    {formError ? (
                      <p className="text-xs text-red-400 font-bold">{formError}</p>
                    ) : null}
                  </div>

                  <div className="shrink-0 px-4 py-3 sm:px-5 sm:py-4 border-t border-white/10 bg-black/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="flex items-center gap-3 cursor-pointer order-2 sm:order-1">
                      <input
                        type="checkbox"
                        className="accent-teal-500 w-4 h-4"
                        checked={currentNode.is_active ?? true}
                        onChange={(e) =>
                          setCurrentNode({ ...currentNode, is_active: e.target.checked })
                        }
                      />
                      <span className="text-[10px] font-black tracking-widest uppercase text-white/60">
                        Show on map
                      </span>
                    </label>
                    <div className="flex gap-2 justify-end order-1 sm:order-2 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={closeModal}
                        className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl font-black text-[10px] tracking-widest uppercase text-white/70 hover:bg-white/10 border border-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="flex-1 sm:flex-none bg-white text-teal-900 px-5 py-2.5 rounded-xl font-black text-[10px] tracking-widest uppercase disabled:opacity-50"
                      >
                        {isSubmitting ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
