/** E.164 Philippine mobile: +63 + 9 + 9 digits */
export const phoneRegex = /^\+639\d{9}$/;

export function normalizePhilippinePhone(
  input: string | null | undefined
): string | null {
  if (input === undefined || input === null) return null;
  const trimmed = String(input).trim();
  if (!trimmed) return null;

  if (phoneRegex.test(trimmed)) return trimmed;

  let digits = trimmed.replace(/\D/g, '');

  if (digits.startsWith('63') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (/^9\d{9}$/.test(digits)) {
    return `+63${digits}`;
  }

  return null;
}

/** Strip stored E.164 / local variants to 10-digit national for +63 input fields */
export function nationalFromStored(stored: string | null | undefined): string {
  if (!stored) return '';
  const normalized = normalizePhilippinePhone(stored);
  if (normalized && normalized.startsWith('+63')) {
    return normalized.slice(3);
  }

  let digits = String(stored).trim().replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length > 1) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidPhilippinePhone(input: string | null | undefined): boolean {
  return normalizePhilippinePhone(input) !== null;
}
