/**
 * Converts a phone number as staff type it (0300-1234567, +92 300 1234567, 3001234567)
 * into the digits-only international form that wa.me links need (923001234567).
 * Returns null when there are not enough digits to be a phone number.
 */
export function toWhatsAppNumber(raw: string | null | undefined): string | null {
  let digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return null;

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('0')) {
    digits = `92${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('3')) {
    digits = `92${digits}`;
  }

  return digits.length >= 11 ? digits : null;
}
