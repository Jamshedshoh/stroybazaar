import { describe, expect, it } from 'vitest';
import { stepAfterError } from './signInSteps';

describe('stepAfterError', () => {
  it('an expired setup goes back to asking for a new code', () => {
    expect(stepAfterError('setupPassword', 'SETUP_INVALID')).toEqual({ kind: 'needsSetup' });
  });

  it('a password not set yet starts the setup', () => {
    expect(stepAfterError('start', 'PASSWORD_NOT_SET')).toEqual({ kind: 'needsSetup' });
  });

  it('other errors stay on the step and are shown', () => {
    expect(stepAfterError('setupPassword', 'WEAK_PASSWORD')).toBeNull();
    expect(stepAfterError('start', 'INVALID_CREDENTIALS')).toBeNull();
  });
});
