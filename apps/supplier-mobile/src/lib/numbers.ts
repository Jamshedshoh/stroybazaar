/**
 * A number as people type it: "1 234,5", "1234.5", "78,5". Spaces (also non-breaking ones,
 * which ru/tj number formatting uses) are ignored and a comma is the decimal mark. Anything
 * else, including "1,234.5" (which mark is the decimal?), is NaN rather than a guess.
 */
export function parseNumber(input: string): number {
  const compact = input.replace(/[\s  ]/g, '');
  if (compact.includes(',') && compact.includes('.')) return Number.NaN;
  const normalized = compact.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : Number.NaN;
}
