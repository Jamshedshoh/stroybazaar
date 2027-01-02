import { countryById, isCountryId, type Locale } from '@stroybazaar/shared';
import type { CodeChannel } from '@/api/client';

/** Where the sign-in flow goes after an auth-api error, or null to stay on the step and show it. */
export function stepAfterError(step: string, code: string): { kind: 'needsSetup' } | { kind: 'start' } | { kind: 'signUp' } | null {
  // No password yet, or the 10 minutes to choose one ran out: (again) offer the one SMS code.
  if (code === 'PASSWORD_NOT_SET' || (code === 'SETUP_INVALID' && step === 'setupPassword')) return { kind: 'needsSetup' };
  // The sign-in code step ran out, or a reset or logout came meanwhile: enter the password again.
  if (code === 'CHALLENGE_INVALID') return { kind: 'start' };
  // Registered already, or a code is asked for since the last step.
  if (code === 'PHONE_TAKEN') return { kind: 'start' };
  if (code === 'CODE_REQUIRED') return { kind: 'signUp' };
  return null;
}

/** After a password that needs a code: choose where it goes first (Telegram connected, nothing sent yet), or enter it. */
export function stepAfterPassword(result: {
  challengeToken: string;
  to: string;
  channel: CodeChannel | null;
}): { kind: 'loginChoose'; challengeToken: string; to: string } | { kind: 'loginCode'; challengeToken: string; to: string; channel: CodeChannel } {
  const { challengeToken, to, channel } = result;
  return channel === null ? { kind: 'loginChoose', challengeToken, to } : { kind: 'loginCode', challengeToken, to, channel };
}

/**
 * Whether the code step says Telegram couldn't be reached: the person asked for Telegram (picked it, or resent on a
 * Telegram step) and the code was texted. It keeps saying so (`before`) while later codes go by SMS.
 */
export function telegramFailed(send: { askedTelegram: boolean; sent: CodeChannel; before?: boolean }): boolean {
  return send.sent === 'sms' && (send.askedTelegram || send.before === true);
}

/**
 * The note under the code step after a send: "New code sent" for Send the code again, or that the 3 codes per
 * 10 minutes are used up (auth-api's `sent: false`). A first pick that sent its code needs none.
 */
export function codeNotice(send: { sent: boolean; again: boolean }): 'login.codeResent' | 'login.codeLimit' | undefined {
  if (!send.sent) return 'login.codeLimit';
  return send.again ? 'login.codeResent' : undefined;
}

/** A resend goes the same way: once the step is SMS ("Send by SMS instead"), it asks for SMS; else auth-api picks. */
export function resendChannel(channel: CodeChannel): 'sms' | undefined {
  return channel === 'sms' ? 'sms' : undefined;
}

/** The code field's label: where the code was sent. */
export function codeLabel(channel: CodeChannel): 'login.code' | 'login.codeTelegram' {
  return channel === 'telegram' ? 'login.codeTelegram' : 'login.code';
}

export type CountryRefusalKey = 'login.countryNotAllowed' | 'login.countryUnknown' | 'login.phoneIncomplete';

/**
 * A phone number refused for its country (403 COUNTRY_NOT_ALLOWED) or its length (422 PHONE_INCOMPLETE), as the
 * app's text with the country's name in `locale`; null for any other error, which keeps the server's message.
 */
export function countryRefusal(code: string, details: unknown, locale: Locale): { key: CountryRefusalKey; vars: Record<string, string | number> } | null {
  if (code !== 'COUNTRY_NOT_ALLOWED' && code !== 'PHONE_INCOMPLETE') return null;
  const id = String((details as { country?: unknown } | null | undefined)?.country ?? '');
  if (!isCountryId(id)) return code === 'COUNTRY_NOT_ALLOWED' ? { key: 'login.countryUnknown', vars: {} } : null;
  const country = countryById(id);
  if (code === 'COUNTRY_NOT_ALLOWED') return { key: 'login.countryNotAllowed', vars: { country: country.names[locale] } };
  return { key: 'login.phoneIncomplete', vars: { country: country.names[locale], digits: country.length, code: country.code } };
}
