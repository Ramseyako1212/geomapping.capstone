import 'package:flutter/material.dart';

/// Breakpoints for phone / tablet / desktop web and native.
class Responsive {
  static double width(BuildContext context) => MediaQuery.sizeOf(context).width;
  static double height(BuildContext context) => MediaQuery.sizeOf(context).height;

  static bool isPhone(BuildContext context) => width(context) < 600;
  static bool isTablet(BuildContext context) =>
      width(context) >= 600 && width(context) < 1100;
  static bool isDesktop(BuildContext context) => width(context) >= 1100;

  /// Short viewport (phone landscape, in-app browsers with chrome).
  static bool isCompactHeight(BuildContext context) => height(context) < 720;

  static bool isCompact(BuildContext context) =>
      isPhone(context) || isCompactHeight(context);

  /// Very narrow phones / PWA chrome (e.g. < 380 logical px).
  static bool isNarrow(BuildContext context) => width(context) < 380;

  static double value(
    BuildContext context, {
    required double phone,
    required double tablet,
    required double desktop,
  }) {
    if (isDesktop(context)) return desktop;
    if (isTablet(context)) return tablet;
    return phone;
  }

  /// Horizontal page inset that scales with width.
  static EdgeInsets pagePadding(BuildContext context, {double vertical = 24}) {
    final w = width(context);
    final horizontal = w < 360
        ? 16.0
        : w < 600
            ? 20.0
            : w < 1100
                ? 28.0
                : 32.0;
    return EdgeInsets.symmetric(horizontal: horizontal, vertical: vertical);
  }

  /// Display / hero title size that shrinks on narrow screens.
  static double displayTitleSize(BuildContext context, {double base = 28}) {
    final w = width(context);
    if (w < 340) return base - 8;
    if (w < 380) return base - 6;
    if (w < 420) return base - 4;
    return base;
  }

  /// Center content on large screens (laptop / iPad landscape).
  static Widget constrainedContent({
    required BuildContext context,
    required Widget child,
    double maxWidth = 520,
  }) {
    return Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}
