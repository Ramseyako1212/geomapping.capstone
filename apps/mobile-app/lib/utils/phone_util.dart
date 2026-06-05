/// E.164 Philippine mobile: +63 + 9 + 9 digits
final RegExp phoneE164RegExp = RegExp(r'^\+639\d{9}$');

/// National format: 9XXXXXXXXX (10 digits)
final RegExp phoneNationalRegExp = RegExp(r'^9\d{9}$');

/// Normalize user input to +639XXXXXXXXX, or null if invalid.
String? normalizePhilippinePhone(String? input) {
  if (input == null) return null;
  final trimmed = input.trim();
  if (trimmed.isEmpty) return null;

  if (phoneE164RegExp.hasMatch(trimmed)) return trimmed;

  var digits = trimmed.replaceAll(RegExp(r'[^0-9]'), '');

  if (digits.startsWith('63') && digits.length >= 12) {
    digits = digits.substring(2);
  }
  if (digits.startsWith('0')) {
    digits = digits.substring(1);
  }

  if (phoneNationalRegExp.hasMatch(digits)) {
    return '+63$digits';
  }

  return null;
}

/// Strip stored E.164 to 10-digit national for +63 input fields.
String nationalFromStored(String? stored) {
  if (stored == null || stored.trim().isEmpty) return '';
  final trimmed = stored.trim();
  if (phoneE164RegExp.hasMatch(trimmed)) {
    return trimmed.substring(3);
  }
  if (trimmed.startsWith('+63')) {
    final digits = trimmed.substring(3).replaceAll(RegExp(r'[^0-9]'), '');
    return digits.length > 10 ? digits.substring(0, 10) : digits;
  }
  final digits = trimmed.replaceAll(RegExp(r'[^0-9]'), '');
  return digits.length > 10 ? digits.substring(0, 10) : digits;
}

bool isValidPhilippinePhone(String? input) {
  return normalizePhilippinePhone(input) != null;
}

String? validatePhilippinePhone(String? value, {bool required = true}) {
  if (value == null || value.trim().isEmpty) {
    return required ? 'This field is required' : null;
  }
  if (!isValidPhilippinePhone(value)) {
    return 'Format must be 9XXXXXXXXX';
  }
  return null;
}
