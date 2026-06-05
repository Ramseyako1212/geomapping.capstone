import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';
import '../config/backend_config.dart';
import '../utils/map_geo.dart';

class MapRouteResult {
  final List<LatLng> points;
  final double distanceMeters;
  final double durationSeconds;

  const MapRouteResult({
    required this.points,
    required this.distanceMeters,
    required this.durationSeconds,
  });
}

/// Fetches a driving route via the backend OSRM proxy (`GET /api/maps/route`).
class MapRouteService {
  static final MapRouteService _instance = MapRouteService._internal();
  factory MapRouteService() => _instance;
  MapRouteService._internal();

  Future<MapRouteResult?> fetchDrivingRoute({
    required LatLng from,
    required LatLng to,
  }) async {
    if (!MapGeo.isValidLatLng(from) || !MapGeo.isValidLatLng(to)) return null;

    final path =
        '/maps/route?from=${from.longitude},${from.latitude}'
        '&to=${to.longitude},${to.latitude}';

    try {
      final response = await http
          .get(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: BackendConfig.jsonApiHeaders,
          )
          .timeout(const Duration(seconds: 15));

      if (response.statusCode != 200) return null;

      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final coords = data['coordinates'] as List<dynamic>?;
      if (coords == null || coords.isEmpty) return null;

      final points = MapGeo.filterValidPoints(
        coords.map((c) {
          final pair = c as List<dynamic>;
          return LatLng(
            (pair[1] as num).toDouble(),
            (pair[0] as num).toDouble(),
          );
        }),
      );

      if (points.length < 2) return null;

      return MapRouteResult(
        points: points,
        distanceMeters: (data['distance'] as num?)?.toDouble() ?? 0,
        durationSeconds: (data['duration'] as num?)?.toDouble() ?? 0,
      );
    } catch (_) {
      return null;
    }
  }
}
