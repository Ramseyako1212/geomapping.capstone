/// Street basemap for native + PWA map screens.
///
/// Esri World Street Map is used because CARTO Voyager now watermarks tiles
/// with "API KEY REQUIRED" unless a CARTO basemap key is billed to the URL.
/// Do not use `tile.openstreetmap.org` in production — OSMF volunteer servers
/// block apps that treat those tiles as a product basemap.
abstract final class MapTiles {
  static const String streetUrlTemplate =
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

  static const List<String> subdomains = <String>[];

  static const String userAgentPackageName = 'com.washqueue.app';

  static const String attribution = '© Esri © OpenStreetMap contributors';
}
