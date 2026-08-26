import 'dart:math' as math;

/// Pure helpers for rejecting GPS jitter and deciding when to sync.
class LiveLocationFilter {
  LiveLocationFilter._();

  /// Haversine distance in meters between two WGS84 points.
  static double distanceMeters({
    required double lat1,
    required double lng1,
    required double lat2,
    required double lng2,
  }) {
    const earthRadiusM = 6371000.0;
    final dLat = _toRad(lat2 - lat1);
    final dLng = _toRad(lng2 - lng1);
    final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(_toRad(lat1)) *
            math.cos(_toRad(lat2)) *
            math.sin(dLng / 2) *
            math.sin(dLng / 2);
    final c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
    return earthRadiusM * c;
  }

  /// Noise radius: ignore moves smaller than the larger of accuracy / floor.
  static double noiseRadiusMeters({
    required double newAccuracyM,
    double? previousAccuracyM,
    required double minMoveMeters,
  }) {
    final acc = math.max(
      newAccuracyM.isFinite && newAccuracyM >= 0 ? newAccuracyM : 0.0,
      previousAccuracyM != null &&
              previousAccuracyM.isFinite &&
              previousAccuracyM >= 0
          ? previousAccuracyM
          : 0.0,
    );
    return math.max(minMoveMeters, acc);
  }

  /// True when the new fix is still inside the previous accuracy circle.
  static bool isJitterMove({
    required double distanceMovedM,
    required double newAccuracyM,
    double? previousAccuracyM,
    required double minMoveMeters,
  }) {
    return distanceMovedM <
        noiseRadiusMeters(
          newAccuracyM: newAccuracyM,
          previousAccuracyM: previousAccuracyM,
          minMoveMeters: minMoveMeters,
        );
  }

  /// Exponential blend toward [next] (alpha in (0, 1]; 1 = no smoothing).
  static double smoothCoord(double previous, double next, double alpha) {
    final a = alpha.clamp(0.05, 1.0);
    return previous + (next - previous) * a;
  }

  static double _toRad(double deg) => deg * math.pi / 180.0;
}
