import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../utils/phone_util.dart';

/// Digits-only Philippine mobile input, max 10 (9XXXXXXXXX). Works on PWA where [maxLength] alone is ignored.
class PhilippinePhoneInputFormatter extends TextInputFormatter {
  const PhilippinePhoneInputFormatter();

  static final RegExp _nonDigits = RegExp(r'[^0-9]');

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    var digits = newValue.text.replaceAll(_nonDigits, '');
    if (digits.startsWith('63') && digits.length > 2) {
      digits = digits.substring(2);
    } else if (digits.startsWith('0') && digits.length > 1) {
      digits = digits.substring(1);
    }
    if (digits.length > 10) {
      digits = digits.substring(0, 10);
    }

    final removed = newValue.text.length - digits.length;
    var offset = newValue.selection.baseOffset - removed;
    if (offset < 0) offset = 0;
    if (offset > digits.length) offset = digits.length;

    return TextEditingValue(
      text: digits,
      selection: TextSelection.collapsed(offset: offset),
    );
  }
}

/// Phone field with fixed +63 prefix and 10-digit national input (9XXXXXXXXX).
class PhilippinePhoneField extends StatefulWidget {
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
  State<PhilippinePhoneField> createState() => _PhilippinePhoneFieldState();
}

class _PhilippinePhoneFieldState extends State<PhilippinePhoneField> {
  @override
  void initState() {
    super.initState();
    _stripCountryCodeFromController();
    widget.controller.addListener(_stripCountryCodeFromController);
  }

  @override
  void didUpdateWidget(covariant PhilippinePhoneField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_stripCountryCodeFromController);
      _stripCountryCodeFromController();
      widget.controller.addListener(_stripCountryCodeFromController);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_stripCountryCodeFromController);
    super.dispose();
  }

  /// Prefills often arrive as +639XXXXXXXXX; strip so the fixed +63 prefix is not doubled.
  void _stripCountryCodeFromController() {
    final current = widget.controller.text;
    final national = nationalFromStored(current);
    if (national == current) return;
    widget.controller.value = TextEditingValue(
      text: national,
      selection: TextSelection.collapsed(offset: national.length),
    );
  }

  @override
  Widget build(BuildContext context) {
    final dense = widget.dense;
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

    final base = widget.decoration ??
        InputDecoration(
          labelText: widget.label,
          hintText: widget.hintText,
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
      controller: widget.controller,
      keyboardType: TextInputType.phone,
      enabled: widget.enabled,
      maxLength: 10,
      maxLengthEnforcement: MaxLengthEnforcement.enforced,
      inputFormatters: [
        const PhilippinePhoneInputFormatter(),
        LengthLimitingTextInputFormatter(10),
      ],
      validator: widget.validator,
      decoration: base.copyWith(
        counterText: '',
        prefixIcon: prefix,
      ),
    );
  }
}
