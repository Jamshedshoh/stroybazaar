// OsonSMS, the SMS provider, reaches only Tajik numbers, so new accounts take only those for now:
// an account with another number could never get a code. Twilio and Telnyx are only backups for the same
// Tajik numbers, so the rule stays: lift it when numbers outside Tajikistan are wanted.

const TAJIK_PHONE = /^\+992\d{9}$/;

export const TAJIK_ONLY_MESSAGE = "Only Tajik phone numbers (+992) can be used for now";

/** A Tajik number in E.164: +992 and nine digits. */
export function isTajikPhone(phone: string): boolean {
  return TAJIK_PHONE.test(phone);
}
