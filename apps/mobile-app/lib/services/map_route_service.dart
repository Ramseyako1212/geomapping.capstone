import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';
import '../config/backend_config.dart';
import '../utils/map_geo.dart';

class MapRouteResult {
  final int index;
  final List<LatLng> points;
  final double distanceMeters;
  final double durationSeconds;

  const MapRouteResult({
    this.index = 0,
    required this.points,
    required this.distanceMeters,
    required this.durationSeconds,
  });

  String get distanceLabel {
    if (distanceMeters >= 1000) {
      return '${(distanceMeters / 1000).toStringAsFixed(1)} km';
    }
    return '${distanceMeters.round()} m';
  }

  String get durationLabel {
    final minutes = (durationSeconds / 60).ceil();
    return '$minutes min';
  }
}

class MapRoutesResponse {
  final List<MapRouteResult> routes;
  final int recommendedIndex;

  const MapRoutesResponse({
    required this.routes,
    required this.recommendedIndex,
  });
}

/// Fetches driving routes via the backend OSRM proxy.
class MapRouteService {
  static final MapRouteService _instance = MapRouteService._internal();
  factory MapRouteService() => _instance;
  MapRouteService._internal();

  MapRouteResult? _parseSingleRoute(Map<String, dynamic> data, {int index = 0}) {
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
      index: index,
      points: points,
      distanceMeters: (data['distance'] as num?)?.toDouble() ?? 0,
      durationSeconds: (data['duration'] as num?)?.toDouble() ?? 0,
    );
  }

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
      return _parseSingleRoute(data);
    } catch (_) {
      return null;
    }
  }

  Future<MapRoutesResponse?> fetchDrivingRoutes({
    required LatLng from,
    required LatLng to,
    int alternatives = 3,
  }) async {
    if (!MapGeo.isValidLatLng(from) || !MapGeo.isValidLatLng(to)) return null;

    final path =
        '/maps/routes?from=${from.longitude},${from.latitude}'
        '&to=${to.longitude},${to.latitude}'
        '&alternatives=$alternatives';

    try {
      final response = await http
          .get(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: BackendConfig.jsonApiHeaders,
          )
          .timeout(const Duration(seconds: 18));

      if (response.statusCode != 200) {
        final single = await fetchDrivingRoute(from: from, to: to);
        if (single == null) return null;
        return MapRoutesResponse(routes: [single], recommendedIndex: 0);
      }

      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final rawRoutes = data['routes'] as List<dynamic>?;
      if (rawRoutes == null || rawRoutes.isEmpty) return null;

      final routes = <MapRouteResult>[];
      for (var i = 0; i < rawRoutes.length; i++) {
        final row = rawRoutes[i] as Map<String, dynamic>;
        final parsed = _parseSingleRoute(row, index: (row['index'] as num?)?.toInt() ?? i);
        if (parsed != null) routes.add(parsed);
      }

      if (routes.isEmpty) return null;

      final recommended = (data['recommended_index'] as num?)?.toInt() ?? 0;
      return MapRoutesResponse(
        routes: routes,
        recommendedIndex: recommended.clamp(0, routes.length - 1),
      );
    } catch (_) {
      final single = await fetchDrivingRoute(from: from, to: to);
      if (single == null) return null;
      return MapRoutesResponse(routes: [single], recommendedIndex: 0);
    }
  }
}
