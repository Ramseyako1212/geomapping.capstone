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
  final IconData? centerIcon;
  final Color? centerIconColor;
  final bool lightLabel;
  final bool showShadow;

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
    this.centerIcon,
    this.centerIconColor,
    this.lightLabel = false,
    this.showShadow = false,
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
        showLabel = false,
        centerIcon = null,
        centerIconColor = null,
        lightLabel = false,
        showShadow = false;

  bool get _isCarwash => color == MapPinColors.carwash;

  String? get _resolvedIconUrl {
    if (centerIcon != null) return null;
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
        painter: MapPinPainter(color: color, showShadow: showShadow),
      ),
    );
  }

  Widget _paintedPin(double pinW, double pinH) {
    return SizedBox(
      width: pinW,
      height: pinH,
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.topCenter,
        children: [
          CustomPaint(
            size: Size(pinW, pinH),
            painter: MapPinPainter(color: color, showShadow: showShadow),
          ),
          if (centerIcon != null)
            Positioned(
              top: pinH * 0.05,
              child: Icon(
                centerIcon,
                size: pinH * 0.28,
                color: centerIconColor ?? Colors.white,
              ),
            ),
        ],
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
        : _paintedPin(pinW, pinH);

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
                  color: lightLabel
                      ? Colors.white.withValues(alpha: 0.95)
                      : const Color(0xFF0F172A).withValues(alpha: 0.92),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: lightLabel ? Colors.transparent : Colors.white12,
                  ),
                ),
                child: Text(
                  label!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: lightLabel ? const Color(0xFF0F172A) : Colors.white,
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

/// Solid colored circle + white icon — matches admin filter chip style.
class FacilityCircleMarker extends StatelessWidget {
  final Color color;
  final IconData icon;
  final double circleSize;
  final double boxWidth;
  final double boxHeight;
  final String? label;
  final bool showLabel;
  final String? badgeText;
  final Color? badgeColor;

  const FacilityCircleMarker({
    super.key,
    required this.color,
    required this.icon,
    required this.circleSize,
    required this.boxWidth,
    required this.boxHeight,
    this.label,
    this.showLabel = false,
    this.badgeText,
    this.badgeColor,
  });

  const FacilityCircleMarker.dot({
    super.key,
    required this.color,
  })  : icon = Icons.circle,
        circleSize = 0,
        boxWidth = 12,
        boxHeight = 12,
        label = null,
        showLabel = false,
        badgeText = null,
        badgeColor = null;

  @override
  Widget build(BuildContext context) {
    if (circleSize <= 0) {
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
            ),
          ),
        ),
      );
    }

    final labelVisible = showLabel && label != null && label!.isNotEmpty;
    final hasBadge = badgeText != null && badgeText!.isNotEmpty;

    return SizedBox(
      width: boxWidth,
      height: boxHeight,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            top: 0,
            left: (boxWidth - circleSize) / 2,
            child: Stack(
              alignment: Alignment.topRight,
              clipBehavior: Clip.none,
              children: [
                Container(
                  width: circleSize,
                  height: circleSize,
                  decoration: BoxDecoration(
                    color: color,
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.9),
                      width: 2,
                    ),
                  ),
                  alignment: Alignment.center,
                  child: Icon(
                    icon,
                    color: Colors.white,
                    size: circleSize * 0.48,
                  ),
                ),
                if (hasBadge)
                  Positioned(
                    right: -8,
                    top: -4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: badgeColor ?? color,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.white, width: 1.5),
                      ),
                      child: Text(
                        badgeText!,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          if (labelVisible)
            Positioned(
              top: circleSize + 2,
              left: 0,
              right: 0,
              child: Center(
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: boxWidth - 8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.95),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      label!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Color(0xFF0F172A),
                        fontSize: 8,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.2,
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
