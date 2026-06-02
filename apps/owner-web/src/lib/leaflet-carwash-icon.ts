/** Classic Leaflet red pinpoint for carwash / shop markers. */
export const LEAFLET_RED_MARKER_URL =
  "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png";

export const LEAFLET_MARKER_SHADOW_URL =
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png";

export function createCarwashLeafletIcon(L: any) {
  return new L.Icon({
    iconUrl: LEAFLET_RED_MARKER_URL,
    shadowUrl: LEAFLET_MARKER_SHADOW_URL,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41],
  });
}
