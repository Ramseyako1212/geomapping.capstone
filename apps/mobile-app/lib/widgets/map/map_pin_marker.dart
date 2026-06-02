import 'package:flutter/material.dart';

import 'map_marker_layout.dart';
import 'map_pin_painter.dart';

/// Locked map pin palette (car wash = Leaflet red marker).
abstract final class MapPinColors {
  static const carwash = Color(0xFFDC2626);
  static const restroom = Color(0xFF0284C7);
  static const pesoVendo = Color(0xFFD97706);
  static const closed = Color(0xFF64748B);
}

/// Same asset as admin / owner web `L.Icon` red pinpoint.
abstract final class MapPinAssets {
  static const leafletRedMarker =
      'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png';
}

/// Map pin — tip anchored at bottom-center of the marker canvas (flutter_map).
class MapPinMarker extends StatelessWidget {
  final Color color;
  final double pinHeight;
  final double scale;
  final String? label;
  final String? badgeText;
  final Color? badgeColor;
  final String? iconUrl;
  final double boxWidth;
  final double boxHeight;
  final bool showLabel;

  const MapPinMarker({
    super.key,
    required this.color,
    required this.pinHeight,
    this.scale = 1.0,
    this.label,
    this.badgeText,
    this.badgeColor,
    this.iconUrl,
    required this.boxWidth,
    required this.boxHeight,
    this.showLabel = false,
  });

  /// Compact dot — centered in marker canvas.
  const MapPinMarker.dot({
    super.key,
    required this.color,
  })  : pinHeight = 0,
        scale = 1,
        label = null,
        badgeText = null,
        badgeColor = null,
        iconUrl = null,
        boxWidth = 18,
        boxHeight = 18,
        showLabel = false;

  bool get _isCarwash => color == MapPinColors.carwash;

  String? get _resolvedIconUrl {
    if (iconUrl != null) {
      if (iconUrl!.isEmpty) return null;
      return iconUrl;
    }
    if (_isCarwash) return MapPinAssets.leafletRedMarker;
    return null;
  }

  Widget _leafletImage(double width, double height) {
    return Image.network(
      _resolvedIconUrl!,
      width: width,
      height: height,
      fit: BoxFit.fill,
      filterQuality: FilterQuality.high,
      errorBuilder: (_, __, ___) => CustomPaint(
        size: Size(width, height),
        painter: MapPinPainter(color: color),
      ),
    );
  }

  Widget _pinBody() {
    final resolved = _resolvedIconUrl;
    final leafletH = pinHeight;
    final leafletW = leafletH * (25 / 41);
    final pinW = pinHeight * 0.72;
    final pinH = pinHeight * 1.12;

    final pin = resolved != null
        ? _leafletImage(leafletW, leafletH)
        : CustomPaint(
            size: Size(pinW, pinH),
            painter: MapPinPainter(color: color),
          );

    if (badgeText == null || badgeText!.isEmpty) {
      return Transform.scale(
        scale: scale,
        alignment: Alignment.bottomCenter,
        child: pin,
      );
    }

    return Transform.scale(
      scale: scale,
      alignment: Alignment.bottomCenter,
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.bottomCenter,
        children: [
          pin,
          Positioned(
            right: -4,
            top: -2,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
              decoration: BoxDecoration(
                color: badgeColor ?? color,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: Colors.white, width: 1.2),
                boxShadow: const [
                  BoxShadow(color: Color(0x44000000), blurRadius: 4),
                ],
              ),
              child: Text(
                badgeText!,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 9,
                  fontWeight: FontWeight.w900,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (pinHeight <= 0) {
      return SizedBox(
        width: boxWidth,
        height: boxHeight,
        child: Center(
          child: Container(
            width: 12,
            height: 12,
            decoration: BoxDecoration(
              color: color,
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 1.5),
              boxShadow: const [
                BoxShadow(color: Color(0x44000000), blurRadius: 4, offset: Offset(0, 1)),
              ],
            ),
          ),
        ),
      );
    }

    final labelVisible = showLabel && label != null && label!.isNotEmpty;

    return SizedBox(
      width: boxWidth,
      height: boxHeight,
      child: Align(
        alignment: Alignment.bottomCenter,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            if (labelVisible) ...[
              Container(
                constraints: BoxConstraints(maxWidth: boxWidth - 8),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: const Color(0xFF0F172A).withValues(alpha: 0.92),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.white12),
                  boxShadow: const [
                    BoxShadow(color: Color(0x66000000), blurRadius: 6, offset: Offset(0, 2)),
                  ],
                ),
                child: Text(
                  label!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.6,
                  ),
                ),
              ),
              const SizedBox(height: 4),
            ],
            _pinBody(),
          ],
        ),
      ),
    );
  }
}
