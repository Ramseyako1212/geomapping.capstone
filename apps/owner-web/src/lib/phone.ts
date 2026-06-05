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

/** Strip stored E.164 to 10-digit national for display in +63 fields */
export function nationalFromStored(stored: string | null | undefined): string {
  if (!stored) return '';
  const trimmed = String(stored).trim();
  if (phoneRegex.test(trimmed)) return trimmed.slice(3);
  if (trimmed.startsWith('+63')) return trimmed.slice(3).replace(/\D/g, '').slice(0, 10);
  return trimmed.replace(/\D/g, '').slice(0, 10);
}

export function isValidPhilippinePhone(input: string | null | undefined): boolean {
  return normalizePhilippinePhone(input) !== null;
}
