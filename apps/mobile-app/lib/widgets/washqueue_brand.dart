import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

/// Brand tokens aligned with admin-web (teal #0D9488 + Zap mark).
abstract final class WashQueueBrand {
  WashQueueBrand._();

  static const Color primary = Color(0xFF0D9488);
  static const Color primaryAccent = Color(0xFF2DD4BF);
  static const Color ink = Color(0xFF0F172A);
}

/// White rounded tile with teal Zap — matches admin sidebar logo.
class WashQueueLogoMark extends StatelessWidget {
  final double size;
  final double iconScale;
  final bool showShadow;

  const WashQueueLogoMark({
    super.key,
    this.size = 44,
    this.iconScale = 0.55,
    this.showShadow = true,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(size * 0.22),
        boxShadow: showShadow
            ? [
                BoxShadow(
                  color: WashQueueBrand.primary.withValues(alpha: 0.28),
                  blurRadius: size * 0.35,
                  offset: Offset(0, size * 0.12),
                ),
              ]
            : null,
      ),
      child: Icon(
        LucideIcons.zap,
        size: size * iconScale,
        color: WashQueueBrand.primary,
      ),
    );
  }
}

/// WASHQUEUE wordmark + optional admin tagline.
class WashQueueWordmark extends StatelessWidget {
  final double titleSize;
  final Color titleColor;
  final bool showTagline;
  final Color? taglineColor;

  const WashQueueWordmark({
    super.key,
    this.titleSize = 28,
    this.titleColor = Colors.white,
    this.showTagline = true,
    this.taglineColor,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          'WASHQUEUE',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: titleColor,
            fontSize: titleSize,
            fontWeight: FontWeight.w900,
            fontStyle: FontStyle.italic,
            letterSpacing: -0.8,
            height: 1,
          ),
        ),
        if (showTagline) ...[
          SizedBox(height: titleSize * 0.22),
          Text(
            'PRECISION FLEET',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: taglineColor ?? WashQueueBrand.primaryAccent.withValues(alpha: 0.9),
              fontSize: titleSize * 0.32,
              fontWeight: FontWeight.w800,
              letterSpacing: titleSize * 0.12,
            ),
          ),
        ],
      ],
    );
  }
}

/// Compact header brand for the explore map (icon + wordmark, no heavy text shadow).
class WashQueueMapHeaderBrand extends StatelessWidget {
  const WashQueueMapHeaderBrand({super.key});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const WashQueueLogoMark(size: 36, iconScale: 0.52, showShadow: true),
        const SizedBox(width: 10),
        Text(
          'WASHQUEUE',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w900,
            fontStyle: FontStyle.italic,
            letterSpacing: -0.5,
            color: Colors.white,
            shadows: const [
              Shadow(color: Color(0x990F172A), blurRadius: 8, offset: Offset(0, 1)),
            ],
          ),
        ),
      ],
    );
  }
}
