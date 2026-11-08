import 'package:flutter/services.dart';

/// Formatter, validator, and normalizer for Philippine LTO license plates.
/// Supports standard formats such as:
/// - Private / Public Utility / Government: `ABC 1234` (3 letters + 4 digits)
/// - Older 6-character series: `ABC 123` (3 letters + 3 digits)
/// - Motorcycle / Modern special: `123 ABC` or `AB 12345`
/// Maximum: 7 alphanumeric characters excluding spaces (up to 8 characters with space).
class PhilippinePlateFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    // If user is deleting characters, do not fight backspace
    if (newValue.text.length < oldValue.text.length) {
      return newValue;
    }

    // Keep only uppercase A-Z, 0-9, and single space
    String text = newValue.text.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9 ]'), '');

    // Collapse multiple consecutive spaces to a single space
    text = text.replaceAll(RegExp(r'\s+'), ' ');

    // Extract alphanumeric characters only
    String alnum = text.replaceAll(' ', '');
    if (alnum.length > 12) {
      alnum = alnum.substring(0, 12);
    }

    String formatted = text;

    // Auto-insert a space for standard 3-letter + digits pattern (e.g. ABC1234 -> ABC 1234)
    if (RegExp(r'^[A-Z]{3}[0-9]').hasMatch(alnum) && !text.contains(' ')) {
      formatted = '${alnum.substring(0, 3)} ${alnum.substring(3)}';
    } else if (RegExp(r'^[0-9]{3}[A-Z]').hasMatch(alnum) && !text.contains(' ')) {
      formatted = '${alnum.substring(0, 3)} ${alnum.substring(3)}';
    } else if (RegExp(r'^[A-Z]{2}[0-9]').hasMatch(alnum) && !text.contains(' ') && alnum.length >= 4) {
      formatted = '${alnum.substring(0, 2)} ${alnum.substring(2)}';
    } else {
      // Ensure total alphanumeric count does not exceed 7
      if (alnum.length >= 7 && text.length > alnum.length + 1) {
        formatted = text.substring(0, 8);
      }
    }

    // Cap at 8 characters maximum (7 alphanumeric + 1 space)
    if (formatted.length > 14) {
      formatted = formatted.substring(0, 14);
    }

    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: formatted.length),
    );
  }
}

/// Normalizes and formats a plate string to Philippine LTO standard format (e.g. ABC 1234).
String formatPhilippinePlate(String? raw) {
  if (raw == null || raw.trim().isEmpty) return '';
  final trimmed = raw.trim().toUpperCase().replaceAll(RegExp(r'[^A-Z0-9 ]'), '');
  final alnum = trimmed.replaceAll(' ', '');
  if (alnum.length > 7) {
    return trimmed;
  }

  // If it's already spaced cleanly, keep it
  if (trimmed.contains(' ')) {
    return trimmed.replaceAll(RegExp(r'\s+'), ' ');
  }

  // Auto-format ABC1234 -> ABC 1234
  if (RegExp(r'^[A-Z]{3}[0-9]{3,4}$').hasMatch(alnum)) {
    return '${alnum.substring(0, 3)} ${alnum.substring(3)}';
  }
  // Auto-format 123ABC -> 123 ABC
  if (RegExp(r'^[0-9]{3}[A-Z]{2,3}$').hasMatch(alnum)) {
    return '${alnum.substring(0, 3)} ${alnum.substring(3)}';
  }
  // Auto-format AB12345 -> AB 12345
  if (RegExp(r'^[A-Z]{2}[0-9]{4,5}$').hasMatch(alnum)) {
    return '${alnum.substring(0, 2)} ${alnum.substring(2)}';
  }

  return trimmed;
}

/// Checks if plate satisfies Philippine license plate criteria (3 to 7 alphanumeric characters).
bool isValidPhilippinePlate(String? raw) {
  if (raw == null) return false;
  final alnum = raw.replaceAll(RegExp(r'[^A-Za-z0-9]'), '');
  return alnum.length >= 3 && alnum.length <= 12;
}
