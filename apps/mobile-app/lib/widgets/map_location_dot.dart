import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart' show Marker;

/// Blue/teal GPS dot used on explore map and owner live-tracking map.
class MapLocationDot extends StatefulWidget {
  final Color color;
  final bool showPulse;
  final double dotSize;

  /// When true, renders only the dot (no 56px box) for stacked label+pin markers.
  final bool compact;

  const MapLocationDot({
    super.key,
    this.color = const Color(0xFF2563EB),
    this.showPulse = true,
    this.dotSize = 20,
    this.compact = false,
  });

  @override
  State<MapLocationDot> createState() => _MapLocationDotState();

  /// Pins dot center to the geographic coordinate in a [boxSize] marker slot.
  static Alignment alignmentForBox({
    double boxSize = 56,
    double dotSize = 20,
  }) {
    return Marker.computePixelAlignment(
      width: boxSize,
      height: boxSize,
      left: boxSize / 2,
      top: boxSize / 2,
    );
  }
}

class _MapLocationDotState extends State<MapLocationDot> with SingleTickerProviderStateMixin {
  AnimationController? _pulseCtrl;

  @override
  void initState() {
    super.initState();
    if (widget.showPulse) {
      _pulseCtrl = AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 1600),
      )..repeat();
    }
  }

  @override
  void didUpdateWidget(MapLocationDot oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.showPulse == widget.showPulse) return;
    if (widget.showPulse) {
      _pulseCtrl ??= AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 1600),
      )..repeat();
    } else {
      _pulseCtrl?.stop();
      _pulseCtrl?.dispose();
      _pulseCtrl = null;
    }
  }

  @override
  void dispose() {
    _pulseCtrl?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.compact) {
      return _buildDotCore();
    }

    const boxSize = 56.0;

    return SizedBox(
      width: boxSize,
      height: boxSize,
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.center,
        children: [_buildDotCore()],
      ),
    );
  }

  Widget _buildDotCore() {
    return Stack(
      clipBehavior: Clip.none,
      alignment: Alignment.center,
      children: [
        if (widget.showPulse && _pulseCtrl != null)
          AnimatedBuilder(
            animation: _pulseCtrl!,
            builder: (context, _) {
              final t = _pulseCtrl!.value;
              final size = widget.dotSize * 0.9 + (widget.dotSize * 1.6 * t);
              final opacity = (1.0 - t).clamp(0.0, 1.0) * 0.45;
              return Container(
                width: size,
                height: size,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: widget.color.withValues(alpha: opacity),
                ),
              );
            },
          ),
        Container(
          width: widget.dotSize,
          height: widget.dotSize,
          decoration: BoxDecoration(
            color: widget.color,
            shape: BoxShape.circle,
            border: Border.all(color: Colors.white, width: 3),
            boxShadow: [
              BoxShadow(
                color: widget.color.withValues(alpha: 0.55),
                blurRadius: 10,
                offset: const Offset(0, 2),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
