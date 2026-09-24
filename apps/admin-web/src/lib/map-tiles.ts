/**
 * Street basemap — Esri World Street Map.
 * CARTO Voyager now stamps "API KEY REQUIRED" without a paid/free CARTO key.
 * Do not use tile.openstreetmap.org in production (OSMF volunteer servers block apps).
 */
export const STREET_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

export const STREET_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.esri.com/">Esri</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export const STREET_TILE_SUBDOMAINS = [] as const;
