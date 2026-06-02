import 'package:latlong2/latlong.dart';

/// Guards against flutter_map CRS crash: "LatLng is not finite".
class MapGeo {
  static const double minZoom = 2.0;
  static const double maxZoom = 18.0;
  static const double minLat = -85.0;
  static const double maxLat = 85.0;

  static bool isValidCoord(double lat, double lng) {
    return lat.isFinite &&
        lng.isFinite &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180;
  }

  static bool isValidLatLng(LatLng? point) {
    if (point == null) return false;
    return isValidCoord(point.latitude, point.longitude);
  }

  /// Clamps to Web-Mercator-safe bounds so extreme pan/zoom cannot produce NaN.
  static LatLng? sanitizeLatLng(LatLng point) {
    if (!point.latitude.isFinite || !point.longitude.isFinite) return null;
    return LatLng(
      point.latitude.clamp(minLat, maxLat),
      point.longitude.clamp(-180.0, 180.0),
    );
  }

  static double? sanitizeZoom(double zoom) {
    if (!zoom.isFinite) return null;
    return zoom.clamp(minZoom, maxZoom);
  }

  static List<LatLng> filterValidPoints(Iterable<LatLng> points) {
    return points.where(isValidLatLng).toList(growable: false);
  }
}
