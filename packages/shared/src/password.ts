/** Shortest password allowed for email sign-in. */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * Why a password for email sign-in is not allowed, or null when it is: at least 12 characters,
 * one of them a special character (not a letter, digit or space). Checked by auth-api and the apps.
 */
export function passwordProblem(password: string): "short" | "special" | null {
  if ([...password].length < MIN_PASSWORD_LENGTH) return "short";
  if (!/[^\p{L}\p{N}\s]/u.test(password)) return "special";
  return null;
}
