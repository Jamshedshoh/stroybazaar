import { describe, expect, it } from 'vitest';
import { codeLabel, resendChannel, stepAfterError } from './signInSteps';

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
