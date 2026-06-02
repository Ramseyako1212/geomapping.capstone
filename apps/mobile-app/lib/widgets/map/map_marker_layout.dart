import 'package:flutter/painting.dart';

/// Layout math for flutter_map markers — tip stays on [LatLng] while zoom changes size.
abstract final class MapMarkerLayout {
  /// Geographic anchor: pin tip / dot center.
  static const pinTip = Alignment(0.0, 1.0);
  static const dotCenter = Alignment.center;

  /// Leaflet red marker aspect (height / width).
  static const double leafletAspect = 41 / 25;

  static bool useDot(double zoom) => zoom < 11.0;

  static bool showLabel(double zoom) => zoom >= 15.0;

  /// Visual scale for pin body (tip anchor unchanged).
  static double pinScale(double zoom) {
    if (zoom < 11) return 1.0;
    return ((zoom - 10) / 6).clamp(0.72, 1.0);
  }

  static double pinHeight(double zoom) {
    if (zoom < 11) return 14;
    return (34 + (zoom - 11) * 2.8).clamp(34.0, 50.0);
  }

  /// Fixed marker canvas — content is bottom-aligned so the tip hits [point].
  static ({double width, double height, Alignment alignment}) canvas({
    required double zoom,
    bool withLabel = false,
  }) {
    if (useDot(zoom)) {
      return (width: 18, height: 18, alignment: dotCenter);
    }
    const pinBoxW = 52.0;
    const pinBoxH = 54.0;
    if (!withLabel || !showLabel(zoom)) {
      return (width: pinBoxW, height: pinBoxH, alignment: pinTip);
    }
    return (width: 140, height: 98, alignment: pinTip);
  }
}
