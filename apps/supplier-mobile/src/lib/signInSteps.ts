/** Where the sign-in flow goes after an auth-api error, or null to stay on the step and show it. */
export function stepAfterError(step: string, code: string): { kind: 'needsSetup' } | { kind: 'start' } | null {
  // No password yet, or the 10 minutes to choose one ran out: (again) offer the one SMS code.
  if (code === 'PASSWORD_NOT_SET' || (code === 'SETUP_INVALID' && step === 'setupPassword')) return { kind: 'needsSetup' };
  // The sign-in code step ran out, or a reset or logout came meanwhile: enter the password again.
  if (code === 'CHALLENGE_INVALID') return { kind: 'start' };
  return null;
}
