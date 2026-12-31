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

/**
 * `count` days from `from`, one block per month, for a calendar laid out in weeks from Monday: `lead` is how
 * many blank cells come before the block's first day so that it sits under its weekday.
 */
export function calendarMonths(from: string, count: number): { month: string; lead: number; days: string[] }[] {
  const months: { month: string; lead: number; days: string[] }[] = [];
  for (let i = 0; i < count; i++) {
    const day = addDays(from, i);
    const month = day.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.days.push(day);
    else months.push({ month, lead: (new Date(fromDay(day)).getUTCDay() + 6) % 7, days: [day] });
  }
  return months;
}

/** How many days from `from` to `to`, both counted: the same day is 1. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((fromDay(to) - fromDay(from)) / DAY_MS) + 1;
}

/** A moment as the value of a date-and-time field, in Tajikistan's time: "2026-12-31T01:15". */
export function tajikInput(moment: string | Date): string {
  return new Date(new Date(moment).getTime() + TAJIK_OFFSET_MS).toISOString().slice(0, 16);
}

/** The moment a date-and-time field names, taken as Tajikistan's time; null for anything else. */
export function fromTajikInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}:00Z`);
  return Number.isNaN(ms) ? null : new Date(ms - TAJIK_OFFSET_MS).toISOString();
}
