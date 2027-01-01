import type { Availability } from '@/api/client';

/**
 * Whether this build hides the assistant. A pass is bought on the website, and a store's review may not allow the app to
 * open what was bought there: a build made with EXPO_PUBLIC_ASSISTANT_PASS=off leaves the assistant out for everyone
 * while suppliers pay for it (agent-api then sends `premium`), and until that is known.
 */
export const assistantHidden = (pass: string | undefined, availability: Pick<Availability, 'available' | 'reason' | 'premium'> | undefined) =>
  pass === 'off' && (!availability || !!availability.premium);
