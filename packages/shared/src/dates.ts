// Calendar days in Tajikistan (UTC+5, no daylight saving), as YYYY-MM-DD strings.
const TAJIK_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fromDay = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Today's date in Tajikistan: it turns over at 19:00 UTC. */
export function tajikToday(now: Date = new Date()): string {
  return toDay(now.getTime() + TAJIK_OFFSET_MS);
}

/** The day `n` days after `day` (before it when `n` is negative). */
export function addDays(day: string, n: number): string {
  return toDay(fromDay(day) + n * DAY_MS);
}

/** How many days from `from` to `to`, both counted: the same day is 1. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((fromDay(to) - fromDay(from)) / DAY_MS) + 1;
}
