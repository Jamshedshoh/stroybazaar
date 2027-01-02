import { describe, expect, it } from 'vitest';
import { codeLabel, codeNotice, countryRefusal, resendChannel, stepAfterError, stepAfterPassword, telegramFailed } from './signInSteps';

describe('stepAfterError', () => {
  it('an expired setup goes back to asking for a new code', () => {
    expect(stepAfterError('setupPassword', 'SETUP_INVALID')).toEqual({ kind: 'needsSetup' });
  });

  it('a password not set yet starts the setup', () => {
    expect(stepAfterError('start', 'PASSWORD_NOT_SET')).toEqual({ kind: 'needsSetup' });
  });

  it('an expired sign-in code step goes back to the password', () => {
    expect(stepAfterError('loginCode', 'CHALLENGE_INVALID')).toEqual({ kind: 'start' });
  });

  it('a wrong sign-in code stays on the code step', () => {
    expect(stepAfterError('loginCode', 'OTP_INVALID')).toBeNull();
  });

  it('other errors stay on the step and are shown', () => {
    expect(stepAfterError('setupPassword', 'WEAK_PASSWORD')).toBeNull();
    expect(stepAfterError('start', 'INVALID_CREDENTIALS')).toBeNull();
  });
});

describe('stepAfterPassword', () => {
  it('a password that needs a choice opens the choose step', () => {
    expect(stepAfterPassword({ challengeToken: 'c', to: 'x', channel: null })).toEqual({ kind: 'loginChoose', challengeToken: 'c', to: 'x' });
  });

  it('a code already sent opens the code step', () => {
    expect(stepAfterPassword({ challengeToken: 'c', to: 'x', channel: 'sms' })).toEqual({ kind: 'loginCode', challengeToken: 'c', to: 'x', channel: 'sms' });
  });
});

describe('telegramFailed', () => {
  it('Telegram asked, the code texted: Telegram could not be reached', () => {
    expect(telegramFailed({ askedTelegram: true, sent: 'sms' })).toBe(true);
  });

  it('Telegram asked and delivered: nothing to say', () => {
    expect(telegramFailed({ askedTelegram: true, sent: 'telegram' })).toBe(false);
  });

  it('SMS chosen: not a failure', () => {
    expect(telegramFailed({ askedTelegram: false, sent: 'sms' })).toBe(false);
  });

  it('a resend by SMS after the failure keeps saying it', () => {
    expect(telegramFailed({ askedTelegram: false, sent: 'sms', before: true })).toBe(true);
  });
});

describe('codeNotice', () => {
  it('Send the code again that sent one says New code sent', () => {
    expect(codeNotice({ sent: true, again: true })).toBe('login.codeResent');
  });

  it('a send past the limit says so, first pick or again', () => {
    expect(codeNotice({ sent: false, again: true })).toBe('login.codeLimit');
    expect(codeNotice({ sent: false, again: false })).toBe('login.codeLimit');
  });

  it('a first pick that sent its code needs no note', () => {
    expect(codeNotice({ sent: true, again: false })).toBeUndefined();
  });
});

describe('the sign-in code step', () => {
  it('a resend after Send by SMS instead stays SMS', () => {
    expect(resendChannel('sms')).toBe('sms');
  });

  it('a resend on a Telegram step lets auth-api pick the way', () => {
    expect(resendChannel('telegram')).toBeUndefined();
  });

  it("a Telegram code step's field says Code from Telegram", () => {
    expect(codeLabel('telegram')).toBe('login.codeTelegram');
    expect(codeLabel('sms')).toBe('login.code');
  });
});

describe('countryRefusal', () => {
  it("a refused country names it in the app's language", () => {
    expect(countryRefusal('COUNTRY_NOT_ALLOWED', { country: 'uz' }, 'ru')).toEqual({ key: 'login.countryNotAllowed', vars: { country: 'Узбекистан' } });
  });

  it('a number of no served country gets the general text', () => {
    expect(countryRefusal('COUNTRY_NOT_ALLOWED', { country: null }, 'en')).toEqual({ key: 'login.countryUnknown', vars: {} });
  });

  it('an incomplete number says how many digits its country has', () => {
    expect(countryRefusal('PHONE_INCOMPLETE', { country: 'kz' }, 'en')).toEqual({
      key: 'login.phoneIncomplete',
      vars: { country: 'Kazakhstan', digits: 10, code: '+7' },
    });
  });

  it("other errors keep the server's message", () => {
    expect(countryRefusal('INVALID_CREDENTIALS', {}, 'en')).toBeNull();
  });
});
