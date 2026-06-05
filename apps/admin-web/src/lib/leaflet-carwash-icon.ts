/** Classic Leaflet red pinpoint for carwash / shop markers. */
export const LEAFLET_RED_MARKER_URL =
  "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png";

export const LEAFLET_MARKER_SHADOW_URL =
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png";

/** Ground shadow for custom DivIcon pins (restroom, vendo, pending). */
export const leafletMarkerShadowHtml = () =>
  `<img src="${LEAFLET_MARKER_SHADOW_URL}" alt="" width="41" height="41" style="position:absolute;left:calc(50% + 3px);top:24px;transform:translate(-50%,0);pointer-events:none;z-index:0;opacity:0.9;" />`;

export function createCarwashLeafletIcon(L: any) {
  return new L.Icon({
    iconUrl: LEAFLET_RED_MARKER_URL,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
  });
}
