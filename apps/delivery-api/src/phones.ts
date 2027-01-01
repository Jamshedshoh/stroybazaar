/** A driver's number as accounts have it (+992…); null when it can't be one. Nine digits are a Tajik number. */
export function driverPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (/^(992)?\d{9}$/.test(digits)) return `+992${digits.slice(-9)}`;
  return /^\s*\+/.test(input) && /^\d{11,15}$/.test(digits) ? `+${digits}` : null;
}
