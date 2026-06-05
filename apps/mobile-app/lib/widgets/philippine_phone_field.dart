import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons/lucide_icons.dart';

/// Phone field with fixed +63 prefix and 10-digit national input (9XXXXXXXXX).
class PhilippinePhoneField extends StatelessWidget {
  const PhilippinePhoneField({
    super.key,
    required this.controller,
    this.validator,
    this.label,
    this.hintText = '9XXXXXXXXX',
    this.enabled = true,
    this.decoration,
    this.dense = false,
  });

  final TextEditingController controller;
  final String? Function(String?)? validator;
  final String? label;
  final String hintText;
  final bool enabled;
  final InputDecoration? decoration;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    final prefix = Padding(
      padding: EdgeInsets.symmetric(horizontal: dense ? 8 : 12),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            LucideIcons.phone,
            color: const Color(0xFF94A3B8),
            size: dense ? 16 : 20,
          ),
          const SizedBox(width: 8),
          Text(
            '+63',
            style: TextStyle(
              color: const Color(0xFF475569),
              fontWeight: FontWeight.bold,
              fontSize: dense ? 14 : 16,
            ),
          ),
          const SizedBox(width: 8),
          Container(
            width: 1,
            height: dense ? 18 : 24,
            color: const Color(0xFFE2E8F0),
          ),
          const SizedBox(width: 8),
        ],
      ),
    );

    final base = decoration ??
        InputDecoration(
          labelText: label,
          hintText: hintText,
          prefixIcon: prefix,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(dense ? 12 : 16),
            borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(dense ? 12 : 16),
            borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(dense ? 12 : 16),
            borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2),
          ),
          errorBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(dense ? 12 : 16),
            borderSide: const BorderSide(color: Colors.red, width: 2),
          ),
        );

    return TextFormField(
      controller: controller,
      keyboardType: TextInputType.phone,
      enabled: enabled,
      maxLength: 10,
      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
      validator: validator,
      decoration: base.copyWith(
        counterText: '',
        prefixIcon: prefix,
      ),
    );
  }
}
