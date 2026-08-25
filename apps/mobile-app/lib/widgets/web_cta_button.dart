import 'package:flutter/material.dart';
import '../utils/web_typography.dart';

/// Material buttons on Flutter web can paint without label text; use this on web.
class WebCtaButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final Color backgroundColor;
  final Color textColor;
  final Color? borderColor;
  final double height;
  final double fontSize;
  final IconData? icon;
  final bool isLoading;
  final bool wrapLabel;

  const WebCtaButton({
    super.key,
    required this.label,
    required this.onPressed,
    required this.backgroundColor,
    required this.textColor,
    this.borderColor,
    this.height = 56,
    this.fontSize = 16,
    this.icon,
    this.isLoading = false,
    this.wrapLabel = false,
  });

  @override
  Widget build(BuildContext context) {
    final labelWidget = Text(
      label,
      textAlign: TextAlign.center,
      maxLines: wrapLabel ? 2 : 1,
      overflow: TextOverflow.ellipsis,
      style: WebTypography.roboto(
        color: textColor,
        fontSize: fontSize,
        fontWeight: FontWeight.w700,
        letterSpacing: 1.2,
        height: 1.25,
      ),
    );

    Widget content;
    if (isLoading) {
      content = SizedBox(
        width: 22,
        height: 22,
        child: CircularProgressIndicator(strokeWidth: 2.4, color: textColor),
      );
    } else if (icon != null) {
      content = Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, color: textColor, size: 18),
          const SizedBox(width: 10),
          Flexible(child: labelWidget),
        ],
      );
    } else {
      content = labelWidget;
    }

    return Material(
      color: onPressed == null && !isLoading
          ? backgroundColor.withValues(alpha: 0.65)
          : backgroundColor,
      borderRadius: BorderRadius.circular(28),
      elevation: borderColor == null ? 6 : 0,
      child: InkWell(
        onTap: isLoading ? null : onPressed,
        borderRadius: BorderRadius.circular(28),
        child: Container(
          width: double.infinity,
          constraints: wrapLabel
              ? BoxConstraints(minHeight: height)
              : BoxConstraints.tightFor(height: height),
          alignment: Alignment.center,
          padding: EdgeInsets.symmetric(
            horizontal: 16,
            vertical: wrapLabel || icon != null ? 12 : 0,
          ),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(28),
            border: borderColor != null
                ? Border.all(color: borderColor!, width: 2)
                : null,
          ),
          child: content,
        ),
      ),
    );
  }
}
