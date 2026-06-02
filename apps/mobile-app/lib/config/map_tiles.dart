/// Shared basemap URLs (native + PWA).
///
/// Satellite uses Esri World Imagery. Adjacent tiles can look different where
/// Esri stitched photos from different dates (sharp grey/green seams) — that
/// is provider imagery, not a bug in the app. Street mode uses CARTO Voyager.
///
/// We avoid Google raster tiles because they paint a large Maps logo on every
/// tile (bottom-left pin icon).
abstract final class MapTiles {
  static const _cartoSubdomains = ['a', 'b', 'c', 'd'];

  static String urlFor(String style) {
    if (style == 'satellite') {
      return 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
    }
    return 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
  }

  static List<String> subdomainsFor(String style) {
    if (style == 'street') return _cartoSubdomains;
    return const [];
  }
}
