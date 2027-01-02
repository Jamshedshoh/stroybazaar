import { fromTajikInput, tajikInput } from '@stroybazaar/shared';

const DAY = 24 * 60 * 60_000;

/** The next moment a clock in Tajikistan shows this time ("14:30", "9.05", "930"); null for anything else. */
export function nextClock(text: string, now: Date = new Date()): string | null {
  const match = /^\s*(\d{1,2})\s*[:.,\- ]?\s*(\d{2})\s*$/.exec(text);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  const on = (day: Date) => fromTajikInput(`${tajikInput(day).slice(0, 10)}T${match[1]!.padStart(2, '0')}:${match[2]}`)!;
  const today = on(now);
  // This very minute counts as now.
  return Date.parse(today) > now.getTime() - 60_000 ? today : on(new Date(now.getTime() + DAY));
}
