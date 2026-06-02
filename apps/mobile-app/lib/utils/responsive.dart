import 'package:flutter/material.dart';

/// Breakpoints for phone / tablet / desktop web and native.
class Responsive {
  static double width(BuildContext context) => MediaQuery.sizeOf(context).width;
  static double height(BuildContext context) => MediaQuery.sizeOf(context).height;

  static bool isPhone(BuildContext context) => width(context) < 600;
  static bool isTablet(BuildContext context) => width(context) >= 600 && width(context) < 1100;
  static bool isDesktop(BuildContext context) => width(context) >= 1100;

  /// Short viewport (phone landscape, in-app browsers with chrome).
  static bool isCompactHeight(BuildContext context) => height(context) < 720;

  static bool isCompact(BuildContext context) =>
      isPhone(context) || isCompactHeight(context);

  static double value(BuildContext context, {
    required double phone,
    required double tablet,
    required double desktop,
  }) {
    if (isDesktop(context)) return desktop;
    if (isTablet(context)) return tablet;
    return phone;
  }

  /// Center content on large screens (laptop / iPad landscape).
  static Widget constrainedContent({
    required BuildContext context,
    required Widget child,
    double maxWidth = 520,
  }) {
    return Center(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}
