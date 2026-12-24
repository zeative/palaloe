/**
 * The country a number typed with a leading 0 belongs to ("0812…" is
 * Indonesian here). A deployment serving another country changes it.
 */
export const DEFAULT_COUNTRY_CODE = "62";

/**
 * What someone typed ("+84 91 234 5678", "0084 91…", "0812-3456-7890") as
 * international digits ("84912345678"). Text that is not a number comes back
 * as whatever digits it has, for the caller to refuse.
 *
 * A number without "+" or a leading 0 is taken as already international.
 * Guessing further would break it: "84…" is Vietnam, not an Indonesian mobile
 * missing its 0.
 */
export function normalizeWhatsappNumber(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (input.trim().startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0"))
    return `${DEFAULT_COUNTRY_CODE}${digits.slice(1)}`;
  return digits;
}

/** "6281234567890" → "+62 812-3456-7890"; other countries as "+84912345678". */
export function formatWhatsappNumber(digits: string): string {
  if (!/^\d{6,}$/.test(digits)) return digits;
  if (!/^62\d{6,}$/.test(digits)) return `+${digits}`;
  const rest = digits.slice(2);
  return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`;
}
