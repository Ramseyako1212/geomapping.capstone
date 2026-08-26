import 'dart:math' as math;

/// Normalize compass / course degrees into [0, 360).
double normalizeHeadingDeg(double headingDeg) {
  var h = headingDeg % 360.0;
  if (h < 0) h += 360.0;
  return h;
}

/// Shortest signed delta from [fromDeg] to [toDeg] in (−180, 180].
double shortestHeadingDeltaDeg(double fromDeg, double toDeg) {
  var delta = (toDeg - fromDeg) % 360.0;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

/// Circular exponential smooth toward [sampleDeg].
double smoothHeadingDeg({
  required double previousDeg,
  required double sampleDeg,
  double alpha = 0.35,
}) {
  final a = alpha.clamp(0.05, 1.0);
  final delta = shortestHeadingDeltaDeg(previousDeg, sampleDeg);
  return normalizeHeadingDeg(previousDeg + delta * a);
}

/// Prefer GPS course while moving; magnetic compass while stationary / slow.
///
/// [gpsCourseDeg] is [Position.heading] (degrees clockwise from north).
/// Invalid / unknown course is typically 0 with low speed — ignored unless
/// [gpsCourseValid] is true.
double resolveDisplayHeadingDeg({
  required double compassDeg,
  double? gpsCourseDeg,
  double speedMps = 0,
  bool gpsCourseValid = false,
  double gpsCourseMinSpeedMps = 1.5,
}) {
  if (gpsCourseValid &&
      gpsCourseDeg != null &&
      gpsCourseDeg.isFinite &&
      speedMps >= gpsCourseMinSpeedMps) {
    return normalizeHeadingDeg(gpsCourseDeg);
  }
  return normalizeHeadingDeg(compassDeg);
}

/// Screen angle for a "facing" cone on a flutter_map marker.
///
/// [headingDeg] — device facing direction, degrees clockwise from geographic north
///   (flutter_compass / GPS course; Android may be −180…180).
/// [mapRotationDeg] — [MapCamera.rotation], degrees (top-of-screen bearing).
/// [markerCounterRotated] — true when the Marker/MarkerLayer uses `rotate: true`
///   (marker stays screen-upright). False when the marker turns with the map
///   (`rotate: false`) — preferred for a facing cone so we never subtract
///   map rotation and counter-rotate the marker at the same time.
double facingConeRadians({
  required double headingDeg,
  required double mapRotationDeg,
  bool markerCounterRotated = false,
}) {
  final heading = normalizeHeadingDeg(headingDeg);

  // Screen-upright marker: local "up" = screen top → subtract map rotation
  // (flutter_map: positive rotation = top-of-screen bearing).
  // Map-locked marker: local "up" = geographic north → heading only.
  final screenDeg =
      markerCounterRotated ? heading - mapRotationDeg : heading;
  return screenDeg * (math.pi / 180.0);
}
