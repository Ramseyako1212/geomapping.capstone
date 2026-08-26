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

/// Strip stored E.164 / local variants to 10-digit national for +63 input fields.
/// Never returns a value that still starts with 63 / +63 — the UI already shows +63.
String nationalFromStored(String? stored) {
  if (stored == null || stored.trim().isEmpty) return '';

  final normalized = normalizePhilippinePhone(stored);
  if (normalized != null && normalized.startsWith('+63')) {
    return normalized.substring(3);
  }

  var digits = stored.trim().replaceAll(RegExp(r'[^0-9]'), '');
  if (digits.startsWith('63') && digits.length >= 12) {
    digits = digits.substring(2);
  }
  if (digits.startsWith('0') && digits.length > 1) {
    digits = digits.substring(1);
  }
  if (digits.length > 10) {
    digits = digits.substring(0, 10);
  }
  return digits;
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
