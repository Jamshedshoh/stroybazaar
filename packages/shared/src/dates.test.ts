import { describe, expect, it } from "vitest";
import { addDays, calendarMonths, daysInclusive, fromTajikInput, tajikInput, tajikToday } from "./dates";

describe("Tajikistan dates", () => {
  it("tajikToday turns over at 19:00 UTC", () => {
    expect(tajikToday(new Date("2026-02-14T18:59:59Z"))).toBe("2026-02-14");
    expect(tajikToday(new Date("2026-02-14T19:00:00Z"))).toBe("2026-02-15");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysInclusive("2026-02-01", "2026-02-14")).toBe(14);
    expect(daysInclusive("2026-02-14", "2026-02-14")).toBe(1);
  });

  it("calendarMonths splits the days into months, each starting under its weekday (Monday first)", () => {
    // 27 Dec 2026 is a Sunday, 1 Jan 2027 a Friday, 1 Feb 2027 a Monday.
    const months = calendarMonths("2026-12-27", 40);
    expect(months.map((m) => [m.month, m.lead, m.days.length])).toEqual([
      ["2026-12", 6, 5],
      ["2027-01", 4, 31],
      ["2027-02", 0, 4],
    ]);
    expect(months[0]!.days[0]).toBe("2026-12-27");
    expect(months[2]!.days.at(-1)).toBe("2027-02-04");
  });
});

describe("tajikInput and fromTajikInput", () => {
  it("turn a moment into a date-and-time field's value in Tajik time, and back", () => {
    expect(tajikInput("2026-12-30T20:15:42.000Z")).toBe("2026-12-31T01:15");
    expect(fromTajikInput("2026-12-31T01:15")).toBe("2026-12-30T20:15:00.000Z");
  });
  it("refuse what isn't a date and time", () => {
    for (const bad of ["", "tomorrow", "2026-12-31", "2026-13-40T10:00", "2026-12-31T10:00Z"]) expect(fromTajikInput(bad)).toBeNull();
  });
});
