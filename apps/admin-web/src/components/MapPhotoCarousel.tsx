"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type MapPhotoCarouselProps = {
  photoUrls: string[];
  className?: string;
  aspectClassName?: string;
  hint?: string;
  /** Hero strip in Google-style place panel — no footer hint */
  variant?: "default" | "hero";
};

/**
 * Reusable photo carousel for admin UI (landscape-friendly).
 * Fleet Map Leaflet popups use inline HTML; use this in React panels when needed.
 */
export default function MapPhotoCarousel({
  photoUrls,
  className = "",
  aspectClassName = "aspect-[16/10]",
  hint = "Use arrows or swipe to browse photos",
  variant = "default",
}: MapPhotoCarouselProps) {
  const isHero = variant === "hero";
  const heroAspect = "aspect-[16/9]";
  const resolvedAspect = isHero ? heroAspect : aspectClassName;
  const maxHeight = isHero ? "max-h-[220px]" : "max-h-[min(36vh,240px)]";
  const urls = photoUrls.filter(Boolean);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [photoUrls.join("|")]);

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => Math.max(0, Math.min(urls.length - 1, i + delta)));
    },
    [urls.length]
  );

  if (urls.length === 0) return null;

  return (
    <div className={`${isHero ? "" : "space-y-2"} ${className}`}>
      <div
        className={`relative overflow-hidden ${isHero ? "rounded-none" : "rounded-xl"} bg-slate-200 ${resolvedAspect} ${maxHeight}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={urls[index]}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
        />
        {urls.length > 1 ? (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={index === 0}
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-900/70 text-white flex items-center justify-center disabled:opacity-30"
              aria-label="Previous photo"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={index === urls.length - 1}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-900/70 text-white flex items-center justify-center disabled:opacity-30"
              aria-label="Next photo"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <span className="absolute bottom-2 right-2 text-[10px] font-black text-white bg-slate-900/65 px-2 py-1 rounded-full">
              {index + 1} / {urls.length}
            </span>
            <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5">
              {urls.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${
                    i === index ? "w-4 bg-white" : "w-1.5 bg-white/50"
                  }`}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
      {!isHero && urls.length > 1 ? (
        <p className="text-[10px] font-bold text-slate-500 text-center">{hint}</p>
      ) : null}
    </div>
  );
}
