import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';

/// Brand tokens aligned with admin-web (teal #0D9488).
abstract final class WashQueueBrand {
  WashQueueBrand._();

  static const Color primary = Color(0xFF0D9488);
  static const Color primaryAccent = Color(0xFF2DD4BF);
  static const Color ink = Color(0xFF0F172A);
  static const String logoAsset = 'assets/branding/app_icon.png';
}

/// WashQueue mark (car + spray + wordmark). No extra circular plate.
class WashQueueLogoMark extends StatelessWidget {
  final double size;
  final double iconScale;
  final bool showShadow;
  final BoxFit fit;

  const WashQueueLogoMark({
    super.key,
    this.size = 44,
    this.iconScale = 1,
    this.showShadow = false,
    this.fit = BoxFit.contain,
  });

  @override
  Widget build(BuildContext context) {
    final image = Image(
      image: kIsWeb
          ? const NetworkImage('/branding/washqueue-logo.png?v=circle-1')
          : const AssetImage(WashQueueBrand.logoAsset) as ImageProvider,
      width: size * iconScale,
      height: size * iconScale,
      fit: fit,
      alignment: Alignment.center,
      filterQuality: FilterQuality.high,
      gaplessPlayback: true,
      errorBuilder: (context, error, stackTrace) {
        return Image.asset(
          WashQueueBrand.logoAsset,
          width: size * iconScale,
          height: size * iconScale,
          fit: fit,
          alignment: Alignment.center,
          filterQuality: FilterQuality.high,
        );
      },
    );

    return ClipOval(
      child: SizedBox(
        width: size,
        height: size,
        child: showShadow
            ? DecoratedBox(
                decoration: BoxDecoration(
                  boxShadow: [
                    BoxShadow(
                      color: WashQueueBrand.primary.withValues(alpha: 0.28),
                      blurRadius: size * 0.35,
                      offset: Offset(0, size * 0.12),
                    ),
                  ],
                ),
                child: Center(child: image),
              )
            : Center(child: image),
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
        const WashQueueLogoMark(size: 40),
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
