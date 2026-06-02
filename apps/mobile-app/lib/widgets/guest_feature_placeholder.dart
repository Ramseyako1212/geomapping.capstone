import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'auth_required_sheet.dart';

/// Full-screen placeholder when a guest opens a signed-in-only tab.
class GuestFeaturePlaceholder extends StatelessWidget {
  final String title;
  final String message;
  final IconData icon;

  const GuestFeaturePlaceholder({
    super.key,
    required this.title,
    required this.message,
    this.icon = LucideIcons.lock,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 48, color: const Color(0xFF94A3B8)),
            const SizedBox(height: 16),
            Text(
              title,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Color(0xFF0F172A),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 14, color: Color(0xFF94A3B8), height: 1.4),
            ),
            const SizedBox(height: 24),
            ElevatedButton(
              onPressed: () => AuthRequiredSheet.show(context, title: title, message: message),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF0D9488),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              ),
              child: const Text('SIGN IN OR CREATE ACCOUNT', style: TextStyle(fontWeight: FontWeight.bold)),
            ),
          ],
        ),
      ),
    );
  }
}
