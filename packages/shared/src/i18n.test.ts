import { describe, expect, it } from "vitest";
import { createTranslator } from "./i18n";

describe("createTranslator", () => {
  it("tajikTime is the time in Tajikistan wherever the page is made", () => {
    const { tajikTime } = createTranslator({}, "en");
    expect(tajikTime("2026-12-30T20:15:00.000Z")).toMatch(/^Dec 31, 1:15\sAM$/);
  });

  it("formats a time of day alone", () => {
    expect(createTranslator({}, "en").time(new Date(2026, 11, 28, 14, 33))).toMatch(/^2:33\sPM$/); // ICU may use U+202F
    expect(createTranslator({}, "ru").time(new Date(2026, 11, 28, 14, 33))).toBe("14:33");
  });

  it("formats a YYYY-MM-DD day as that day in every time zone", () => {
    const { day } = createTranslator({}, "en");
    expect(day("2026-02-01")).toBe("Feb 1, 2026");
    expect(day("2026-12-31")).toBe("Dec 31, 2026");
  });

  it("names a calendar's month, capitalised, and its weekdays from Monday", () => {
    const en = createTranslator({}, "en");
    expect(en.month("2027-01")).toBe("January 2027");
    expect(en.weekdays()).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(createTranslator({}, "ru").month("2027-01")).toMatch(/^Январь 2027/);
  });

  it("formats money in another currency when given one", () => {
    const { money } = createTranslator({}, "en");
    expect(money(12.5, "USD")).toContain("$");
    expect(money(12.5, "USD")).toContain("12.50");
    expect(money(12.5)).toContain("TJS");
  });
});
