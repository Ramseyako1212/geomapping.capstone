/// Street basemap for native map screens.
///
/// Default is OpenStreetMap (no API key). CARTO Voyager is kept as an optional
/// style but now requires a Carto API key or it shows "API KEY REQUIRED".
abstract final class MapTiles {
  static const List<String> streetSubdomains = ['a', 'b', 'c'];

  /// Default basemap — no API key required.
  static const String streetUrlTemplate =
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  /// Optional CARTO style (needs apikey or shows watermark).
  static const String cartoVoyagerUrlTemplate =
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

  static const List<String> cartoSubdomains = ['a', 'b', 'c', 'd'];

  /// Extra fallback alias (same as [streetUrlTemplate]).
  static const String osmFallbackUrlTemplate = streetUrlTemplate;
}
