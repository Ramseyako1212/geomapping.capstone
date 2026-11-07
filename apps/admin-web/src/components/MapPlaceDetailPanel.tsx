"use client";

import { X, MapPin, Car, Droplets, Coins, Clock, ImageIcon } from "lucide-react";
import MapPhotoCarousel from "@/components/MapPhotoCarousel";

export type PlaceDetailField = {
  label: string;
  value: string;
  mono?: boolean;
  fullWidth?: boolean;
};

export type SelectedPlace = {
  rowId: string;
  id: string;
  type: "approved" | "pending" | "pee" | "vendo";
  name: string;
  statusLabel: string;
  address: string;
  contact?: string | null;
  queueCapacity?: number | null;
  notes?: string | null;
  photoUrls: string[];
  latitude: number;
  longitude: number;
  fields: PlaceDetailField[];
};

type MapPlaceDetailPanelProps = {
  place: SelectedPlace;
  onClose: () => void;
};

const TYPE_META = {
  approved: {
    icon: Car,
    badgeClass: "text-red-400",
    chipClass: "bg-red-600/20 border-red-500/30 text-red-300",
  },
  pending: {
    icon: Droplets,
    badgeClass: "text-amber-400",
    chipClass: "bg-amber-500/20 border-amber-500/30 text-amber-300",
  },
  pee: {
    icon: Droplets,
    badgeClass: "text-sky-400",
    chipClass: "bg-sky-600/20 border-sky-500/30 text-sky-300",
  },
  vendo: {
    icon: Coins,
    badgeClass: "text-amber-400",
    chipClass: "bg-amber-600/20 border-amber-500/30 text-amber-300",
  },
} as const;

function DetailGrid({ fields }: { fields: PlaceDetailField[] }) {
  if (fields.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-white/5 pt-4">
      {fields.map((field) => (
        <div
          key={`${field.label}-${field.value}`}
          className={field.fullWidth ? "col-span-2" : "min-w-0"}
        >
          <dt className="text-[10px] font-black text-white tracking-[0.12em] uppercase">
            {field.label}
          </dt>
          <dd
            className={`mt-1 text-sm font-bold leading-relaxed break-words ${
              field.mono ? "text-teal-400 font-mono text-xs break-all" : "text-white"
            }`}
          >
            {field.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function MapPlaceDetailPanel({ place, onClose }: MapPlaceDetailPanelProps) {
  const meta = TYPE_META[place.type];
  const Icon = meta.icon;
  const hasPhotos = place.photoUrls.length > 0;

  return (
    <div className="network-map-place-detail h-full flex flex-col glass-card !rounded-none border-0 shadow-none overflow-hidden text-white">
      <div className="relative shrink-0 bg-white/5">
        {hasPhotos ? (
          <MapPhotoCarousel photoUrls={place.photoUrls} variant="hero" className="w-full" />
        ) : (
          <div className="aspect-[16/9] max-h-[200px] flex flex-col items-center justify-center gap-2 bg-white/[0.03]">
            <ImageIcon className="w-8 h-8 text-white/20" />
            <span className="text-[8px] font-black text-white/25 uppercase tracking-widest">
              No photos
            </span>
          </div>
        )}
        {hasPhotos && place.photoUrls.length > 1 ? (
          <span className="absolute bottom-2 left-2 z-10 text-[9px] font-black bg-black/60 text-white px-2 py-0.5 rounded-full">
            {place.photoUrls.length} photos
          </span>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-2 right-2 z-10 w-8 h-8 rounded-lg bg-black/50 hover:bg-white text-white hover:text-teal-900 flex items-center justify-center transition-all backdrop-blur-sm"
          aria-label="Close details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 border ${meta.chipClass}`}
          >
            <Icon className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-black italic tracking-tight uppercase leading-tight break-words text-white">
              {place.name}
            </h2>
            <p
              className={`text-xs font-black uppercase tracking-[0.1em] mt-1 ${meta.badgeClass}`}
            >
              {place.statusLabel}
            </p>
            {place.address ? (
              <div className="flex items-start gap-1.5 text-sm font-bold text-white mt-2">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug break-words">{place.address}</span>
              </div>
            ) : null}
          </div>
        </div>

        <DetailGrid fields={place.fields} />

        <div className="flex items-center gap-2 pt-2 border-t border-white/5 text-xs font-bold text-white">
          <Clock className="w-4 h-4 shrink-0 text-teal-400" />
          <span className="font-mono text-teal-400">
            {place.latitude.toFixed(5)}, {place.longitude.toFixed(5)}
          </span>
        </div>
      </div>
    </div>
  );
}
