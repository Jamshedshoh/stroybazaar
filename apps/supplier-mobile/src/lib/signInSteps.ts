/** Where the sign-in flow goes after an auth-api error, or null to stay on the step and show it. */
export function stepAfterError(step: string, code: string): { kind: 'needsSetup' } | null {
  // No password yet, or the 10 minutes to choose one ran out: (again) offer the one SMS code.
  if (code === 'PASSWORD_NOT_SET' || (code === 'SETUP_INVALID' && step === 'setupPassword')) return { kind: 'needsSetup' };
  return null;
}
