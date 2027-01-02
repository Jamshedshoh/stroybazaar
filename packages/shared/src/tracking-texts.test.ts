import { describe, expect, it } from "vitest";
import { LOCALES } from "./locales";
import { arrivalText, readArrival, trackingErrorText, trackingTexts } from "./tracking-texts";

const now = new Date("2027-01-05T09:57:00Z"); // 14:57 in Tajikistan
const arrival = (at: string, late = false) => ({ at, late });

describe("arrivalText", () => {
  it("names the time in Tajikistan", () => {
    expect(arrivalText(arrival("2027-01-05T10:40:00Z"), "en", now)).toBe("Arrives about 15:40");
    expect(arrivalText(arrival("2027-01-05T10:40:00Z"), "ru", now)).toBe("Приедет примерно в 15:40");
    expect(arrivalText(arrival("2027-01-05T10:40:00Z"), "tj", now)).toContain("15:40");
  });
  it("adds the day when it isn't today there", () => {
    // 19:30 UTC is already 00:30 on the 6th.
    expect(arrivalText(arrival("2027-01-05T19:30:00Z"), "en", now)).toMatch(/Jan 6.*00:30/);
    for (const locale of LOCALES) expect(arrivalText(arrival("2027-01-06T10:40:00Z"), locale, now)).toMatch(/6.*15:40/);
  });
  it("doesn't pretend a passed time is still coming", () => {
    expect(arrivalText(arrival("2027-01-05T09:30:00Z", true), "en", now)).toBe("Running late: was expected about 14:30");
  });
});

it("has every text in every language, with the same blanks", () => {
  const blanks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const locale of LOCALES) {
    for (const [key, text] of Object.entries(trackingTexts.en)) {
      const own = trackingTexts[locale][key as keyof typeof trackingTexts.en];
      expect(own, `${locale} ${key}`).toBeTruthy();
      expect(blanks(own), `${locale} ${key}`).toEqual(blanks(text));
    }
  }
});

it("explains refusals", () => {
  expect(trackingErrorText("BAD_TIME", "en")).toMatch(/time/);
  expect(trackingErrorText("SOMETHING", "en")).toBeNull();
});

it("reads the time a form names", () => {
  expect(readArrival("60", "", now)).toEqual({ at: "2027-01-05T10:57:00.000Z" });
  expect(readArrival("other", "2027-01-05T15:40", now)).toEqual({ at: "2027-01-05T10:40:00.000Z" });
  expect(readArrival("none", "", now)).toEqual({ at: null });
  for (const bad of [["other", ""], ["other", "2027-01-05T14:30"], ["7", ""]] as const) expect(readArrival(bad[0], bad[1], now)).toEqual({ error: "BAD_TIME" });
});
