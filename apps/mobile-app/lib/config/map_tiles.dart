/// Street basemap for native map screens (CARTO Voyager).
abstract final class MapTiles {
  static const List<String> streetSubdomains = ['a', 'b', 'c', 'd'];

  static const String streetUrlTemplate =
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

  /// Fallback when CARTO is blocked on a network.
  static const String osmFallbackUrlTemplate =
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
}
