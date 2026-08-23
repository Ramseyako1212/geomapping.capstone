import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';
import '../config/backend_config.dart';
import '../services/auth_service.dart';
import '../utils/map_geo.dart';
import 'map_route_service.dart';

/// Saves or clears the customer's navigation state for owner tracking.
class NavigationRouteService {
  static final NavigationRouteService _instance = NavigationRouteService._internal();
  factory NavigationRouteService() => _instance;
  NavigationRouteService._internal();

  Future<bool> saveRouteOptions({
    required String shopId,
    required int recommendedIndex,
    required List<MapRouteResult> routes,
  }) async {
    final token = await AuthService().getAuthToken();
    if (token == null) return false;

    final payloadRoutes = routes.map((route) {
      final coordinates = route.points
          .where(MapGeo.isValidLatLng)
          .map((p) => [p.longitude, p.latitude])
          .toList();
      return {
        'index': route.index,
        'coordinates': coordinates,
        'distance_m': route.distanceMeters,
        'duration_s': route.durationSeconds,
      };
    }).where((r) => (r['coordinates'] as List).length >= 2).toList();

    if (payloadRoutes.isEmpty) return false;

    try {
      final response = await http
          .patch(
            Uri.parse(BackendConfig.getApiUrl(path: '/profile/navigation-route')),
            headers: BackendConfig.authHeaders(token),
            body: jsonEncode({
              'phase': 'choosing',
              'shop_id': shopId,
              'recommended_index': recommendedIndex,
              'routes': payloadRoutes,
            }),
          )
          .timeout(const Duration(seconds: 10));

      return response.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  Future<bool> saveSelectedRoute({
    required String shopId,
    required int routeIndex,
    required List<LatLng> points,
    required double distanceMeters,
    required double durationSeconds,
  }) async {
    final token = await AuthService().getAuthToken();
    if (token == null) return false;

    final coordinates = points
        .where(MapGeo.isValidLatLng)
        .map((p) => [p.longitude, p.latitude])
        .toList();
    if (coordinates.length < 2) return false;

    try {
      final response = await http
          .patch(
            Uri.parse(BackendConfig.getApiUrl(path: '/profile/navigation-route')),
            headers: BackendConfig.authHeaders(token),
            body: jsonEncode({
              'phase': 'navigating',
              'shop_id': shopId,
              'route_index': routeIndex,
              'coordinates': coordinates,
              'distance_m': distanceMeters,
              'duration_s': durationSeconds,
            }),
          )
          .timeout(const Duration(seconds: 10));

      return response.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  Future<void> clearSelectedRoute() async {
    final token = await AuthService().getAuthToken();
    if (token == null) return;

    try {
      await http
          .patch(
            Uri.parse(BackendConfig.getApiUrl(path: '/profile/navigation-route')),
            headers: BackendConfig.authHeaders(token),
            body: jsonEncode({'clear': true}),
          )
          .timeout(const Duration(seconds: 8));
    } catch (_) {}
  }
}
