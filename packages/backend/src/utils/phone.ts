/** E.164 Philippine mobile: +63 + 9 + 9 digits */
export const phoneRegex = /^\+639\d{9}$/;

/**
 * Normalize user input (national 9XXXXXXXXX, 09…, 639…, or +639…) to +639XXXXXXXXX.
 */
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

export function isValidPhilippinePhone(input: string | null | undefined): boolean {
  return normalizePhilippinePhone(input) !== null;
}
