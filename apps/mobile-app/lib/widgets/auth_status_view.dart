import 'package:flutter/material.dart';
import '../utils/responsive.dart';

/// Full-viewport centered status block for auth success / empty states.
/// Uses [SizedBox.expand] + [Center] so Flutter web cannot stick content to the top.
class AuthStatusView extends StatelessWidget {
  final IconData icon;
  final String title;
  final Widget message;
  final Widget? primaryAction;
  final Widget? secondaryAction;
  final Color iconColor;
  final Color iconBackground;

  const AuthStatusView({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    this.primaryAction,
    this.secondaryAction,
    this.iconColor = const Color(0xFF0D9488),
    this.iconBackground = const Color(0xFFECFDF5),
  });

  @override
  Widget build(BuildContext context) {
    final horizontal = Responsive.isNarrow(context) ? 28.0 : 40.0;

    return SizedBox.expand(
      child: Center(
        child: SingleChildScrollView(
          padding: EdgeInsets.symmetric(horizontal: horizontal, vertical: 24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Container(
                  width: 88,
                  height: 88,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: iconBackground,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(icon, color: iconColor, size: 40),
                ),
                const SizedBox(height: 28),
                Text(
                  title,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF0F172A),
                    letterSpacing: -0.4,
                    height: 1.2,
                  ),
                ),
                const SizedBox(height: 12),
                DefaultTextStyle(
                  style: const TextStyle(
                    fontSize: 15,
                    height: 1.55,
                    color: Color(0xFF64748B),
                  ),
                  textAlign: TextAlign.center,
                  child: message,
                ),
                if (primaryAction != null) ...[
                  const SizedBox(height: 36),
                  SizedBox(width: double.infinity, child: primaryAction),
                ],
                if (secondaryAction != null) ...[
                  const SizedBox(height: 8),
                  secondaryAction!,
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

ButtonStyle authPrimaryButtonStyle() {
  return ElevatedButton.styleFrom(
    backgroundColor: const Color(0xFF0D9488),
    foregroundColor: Colors.white,
    elevation: 0,
    minimumSize: const Size(double.infinity, 54),
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
  );
}

const authPrimaryButtonTextStyle = TextStyle(
  fontWeight: FontWeight.w700,
  fontSize: 15,
  letterSpacing: 0.2,
);
