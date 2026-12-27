// Sign-in phone fields show the Tajik country code, +992, in gray, and the person types the rest of the number.

/** The country code the phone fields show before what the person types. */
export const PHONE_FIELD_CODE = "+992";

const TAJIK_CODE_TYPED = /^\s*\+\s*992[\s-]*/;

/**
 * What a phone field shows after the gray +992: `phone` without its own +992. For a number going back into the
 * field, and for one pasted or autofilled in full. Anything else is left as typed.
 */
export function phoneRest(phone: string): string {
  return phone.replace(TAJIK_CODE_TYPED, "");
}

/**
 * The phone number for what was typed after the gray +992: +992 and the digits, whatever their count (the
 * server says if the number is wrong). A number typed with its own "+" (another country's, or a full number)
 * is taken as it is, and so is a full Tajik number without its "+".
 */
export function phoneFromField(rest: string): string {
  const typed = rest.trim();
  const digits = typed.replace(/\D/g, "");
  if (typed.startsWith("+")) return `+${digits}`;
  if (digits.length === 12 && digits.startsWith("992")) return `+${digits}`;
  return `${PHONE_FIELD_CODE}${digits}`;
}
