import type { SelectedPlace } from "@/components/MapPlaceDetailPanel";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const buildCarouselHtml = (urls: string[]) => {
  if (urls.length === 0) return "";
  const slides = urls
    .map(
      (u) =>
        `<div class="network-map-popup__slide"><img src="${escapeHtml(u)}" alt="" loading="lazy" /></div>`
    )
    .join("");
  const multi = urls.length > 1;
  return `<div class="network-map-popup__media">
    <div class="network-map-popup__carousel" data-map-carousel>
      <div class="network-map-popup__track">${slides}</div>
      ${
        multi
          ? `<button type="button" class="network-map-popup__nav network-map-popup__nav--prev" data-carousel-prev aria-label="Previous photo">‹</button>
             <button type="button" class="network-map-popup__nav network-map-popup__nav--next" data-carousel-next aria-label="Next photo">›</button>
             <span class="network-map-popup__counter">1 / ${urls.length}</span>`
          : ""
      }
    </div>
    ${
      multi
        ? `<p class="network-map-popup__photo-hint">${urls.length} photos — swipe or use arrows</p>`
        : ""
    }
  </div>`;
};

export const buildMapPopupHtml = (opts: {
  title: string;
  statusLabel: string;
  address?: string | null;
  contact?: string | null;
  queueCapacity?: number | null;
  photoUrls?: string[];
  notes?: string | null;
  latitude?: number;
  longitude?: number;
}) => {
  const urls = (opts.photoUrls || []).filter(Boolean);
  const hasMedia = urls.length > 0;

  const detailItems: string[] = [];
  if (opts.address) {
    detailItems.push(
      `<p class="network-map-popup__detail"><span class="network-map-popup__label">Location</span>${escapeHtml(opts.address)}</p>`
    );
  }
  if (opts.contact) {
    detailItems.push(
      `<p class="network-map-popup__detail"><span class="network-map-popup__label">Contact</span>${escapeHtml(opts.contact)}</p>`
    );
  }
  if (opts.queueCapacity != null && opts.queueCapacity > 0) {
    detailItems.push(
      `<p class="network-map-popup__detail"><span class="network-map-popup__label">Capacity</span>${opts.queueCapacity}</p>`
    );
  }
  if (opts.notes) {
    detailItems.push(
      `<p class="network-map-popup__detail"><span class="network-map-popup__label">Notes</span>${escapeHtml(opts.notes)}</p>`
    );
  }
  if (
    opts.latitude != null &&
    opts.longitude != null &&
    Number.isFinite(opts.latitude) &&
    Number.isFinite(opts.longitude)
  ) {
    detailItems.push(
      `<p class="network-map-popup__detail network-map-popup__coords"><span class="network-map-popup__label">Coordinates</span>${opts.latitude.toFixed(5)}, ${opts.longitude.toFixed(5)}</p>`
    );
  }

  const detailsBlock =
    detailItems.length > 0
      ? `<div class="network-map-popup__details">${detailItems.join("")}</div>`
      : "";

  return `<div class="network-map-popup network-map-popup--landscape${hasMedia ? "" : " network-map-popup--no-media"}">
    <div class="network-map-popup__body">
      ${buildCarouselHtml(urls)}
      <div class="network-map-popup__info">
        <h3 class="network-map-popup__title">${escapeHtml(opts.title)}</h3>
        <p class="network-map-popup__status">${escapeHtml(opts.statusLabel)}</p>
        ${detailsBlock}
      </div>
    </div>
  </div>`;
};

export const buildMapPopupHtmlFromPlace = (place: SelectedPlace) => {
  const popupOnlyNotes = place.notes?.trim() || null;
  return buildMapPopupHtml({
    title: place.name,
    statusLabel: place.statusLabel,
    address: place.address,
    contact: place.contact,
    queueCapacity: place.queueCapacity,
    photoUrls: place.photoUrls,
    notes: popupOnlyNotes,
    latitude: place.latitude,
    longitude: place.longitude,
  });
};

const initMapPopupCarousels = (root: HTMLElement) => {
  root.querySelectorAll<HTMLElement>("[data-map-carousel]").forEach((carousel) => {
    const track = carousel.querySelector<HTMLElement>(".network-map-popup__track");
    const slides = carousel.querySelectorAll(".network-map-popup__slide");
    const counter = carousel.querySelector(".network-map-popup__counter");
    const prevBtn = carousel.querySelector<HTMLButtonElement>("[data-carousel-prev]");
    const nextBtn = carousel.querySelector<HTMLButtonElement>("[data-carousel-next]");
    if (!track || slides.length === 0) return;

    let index = 0;

    const goTo = (next: number) => {
      index = Math.max(0, Math.min(slides.length - 1, next));
      track.style.transform = `translate3d(-${index * 100}%, 0, 0)`;
      if (counter) counter.textContent = `${index + 1} / ${slides.length}`;
      prevBtn?.toggleAttribute("disabled", index === 0);
      nextBtn?.toggleAttribute("disabled", index === slides.length - 1);
    };

    prevBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      goTo(index - 1);
    });
    nextBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      goTo(index + 1);
    });

    let touchStartX = 0;
    carousel.addEventListener(
      "touchstart",
      (e) => {
        touchStartX = e.touches[0]?.clientX ?? 0;
      },
      { passive: true }
    );
    carousel.addEventListener(
      "touchend",
      (e) => {
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX;
        if (Math.abs(dx) < 40) return;
        goTo(dx < 0 ? index + 1 : index - 1);
      },
      { passive: true }
    );

    goTo(0);
  });
};

export type AttachMapPopupOptions = {
  onClick?: () => void;
  paddingTopLeft?: number;
};

/** Leaflet popup: landscape card, hover to preview, click for selection. */
export const attachMapPopup = (
  L: typeof import("leaflet"),
  marker: L.Marker,
  html: string,
  options?: AttachMapPopupOptions
) => {
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  const clearCloseTimer = () => {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = undefined;
    }
  };

  const scheduleClose = (m: L.Marker) => {
    clearCloseTimer();
    closeTimer = setTimeout(() => m.closePopup(), 320);
  };

  const padLeft = options?.paddingTopLeft ?? 48;

  marker.bindPopup(html, {
    maxWidth: 620,
    minWidth: 320,
    className: "network-map-leaflet-popup",
    autoPan: false,
    keepInView: false,
    autoPanPaddingTopLeft: L.point(padLeft, 48),
    autoPanPaddingBottomRight: L.point(48, 48),
  });

  marker.on("mouseover", () => {
    clearCloseTimer();
    marker.openPopup();
  });

  marker.on("mouseout", () => scheduleClose(marker));

  marker.on("click", () => {
    clearCloseTimer();
    marker.openPopup();
    options?.onClick?.();
  });

  marker.on("popupopen", () => {
    const el = marker.getPopup()?.getElement();
    if (!el) return;
    initMapPopupCarousels(el);
    const onEnter = () => clearCloseTimer();
    const onLeave = () => scheduleClose(marker);
    el.addEventListener("mouseenter", onEnter);
    el.addEventListener("mouseleave", onLeave);
  });
};
