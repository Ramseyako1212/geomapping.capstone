import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// CanvasKit web builds need an explicit font download or all [Text] renders blank.
class WebTypography {
  static Future<void> ensureLoaded() async {
    if (!kIsWeb) return;
    await GoogleFonts.pendingFonts([GoogleFonts.inter()]);
  }

  static TextStyle roboto({
    required Color color,
    double fontSize = 14,
    FontWeight fontWeight = FontWeight.w400,
    double? letterSpacing,
    double? height,
  }) {
    if (kIsWeb) {
      return GoogleFonts.inter(
        color: color,
        fontSize: fontSize,
        fontWeight: fontWeight,
        letterSpacing: letterSpacing,
        height: height,
      );
    }
    return TextStyle(
      color: color,
      fontSize: fontSize,
      fontWeight: fontWeight,
      letterSpacing: letterSpacing,
      height: height,
    );
  }

  static ThemeData theme(ThemeData base) {
    if (!kIsWeb) return base;
    final text = GoogleFonts.interTextTheme(base.textTheme);
    return base.copyWith(
      textTheme: text,
      primaryTextTheme: text,
    );
  }
}
