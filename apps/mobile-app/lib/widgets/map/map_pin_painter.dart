import 'package:flutter/material.dart';

/// Classic map teardrop pin — tip at bottom center, white center hole.
class MapPinPainter extends CustomPainter {
  final Color color;
  final bool showHole;
  final bool showShadow;

  const MapPinPainter({
    required this.color,
    this.showHole = true,
    this.showShadow = false,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final cx = w / 2;

    final path = Path();
    final bulbR = w * 0.38;
    final bulbCenterY = bulbR + h * 0.06;

    path.moveTo(cx, h - 1);
    path.cubicTo(w * 0.02, h * 0.58, w * 0.02, bulbCenterY + bulbR * 0.3, cx - bulbR, bulbCenterY);
    path.arcToPoint(
      Offset(cx + bulbR, bulbCenterY),
      radius: Radius.circular(bulbR),
      clockwise: true,
    );
    path.cubicTo(w * 0.98, bulbCenterY + bulbR * 0.3, w * 0.98, h * 0.58, cx, h - 1);
    path.close();

    if (showShadow) {
      canvas.drawShadow(
        path,
        Colors.black.withValues(alpha: 0.35),
        5,
        true,
      );
    }
    canvas.drawPath(path, Paint()..color = color..style = PaintingStyle.fill);

    if (showHole) {
      final holeR = w * 0.17;
      canvas.drawCircle(
        Offset(cx, bulbCenterY - bulbR * 0.05),
        holeR,
        Paint()..color = Colors.white,
      );
    }
  }

  @override
  bool shouldRepaint(covariant MapPinPainter oldDelegate) =>
      oldDelegate.color != color ||
      oldDelegate.showHole != showHole ||
      oldDelegate.showShadow != showShadow;
}
