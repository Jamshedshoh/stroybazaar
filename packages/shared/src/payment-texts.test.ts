import { describe, expect, it } from "vitest";
import { LOCALES } from "./locales";
import { endsSoon, paymentErrorText, paymentTexts } from "./payment-texts";

describe("paymentTexts", () => {
  it("has the same texts and the same {names} in every language", () => {
    const names = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort();
    for (const locale of LOCALES) {
      expect(Object.keys(paymentTexts[locale]).sort()).toEqual(Object.keys(paymentTexts.en).sort());
      for (const [key, value] of Object.entries(paymentTexts[locale])) {
        expect([key, value.trim().length > 0, names(value)]).toEqual([key, true, names(paymentTexts.en[key as keyof typeof paymentTexts.en])]);
      }
    }
  });
});

describe("paymentErrorText", () => {
  it("names a payment refusal in the person's language, and nothing else", () => {
    expect(paymentErrorText("TOO_LATE", "en")).toContain("over");
    expect(paymentErrorText("TOO_LATE", "ru")).not.toBe(paymentErrorText("TOO_LATE", "en"));
    expect(paymentErrorText("SOMETHING_ELSE", "en")).toBeNull();
    expect(paymentErrorText("toString", "en")).toBeNull();
  });
});

it("points out an end from three days before it", () => {
  const now = Date.parse("2027-01-10T00:00:00Z");
  expect(["2027-01-09T23:00:00Z", "2027-01-10T01:00:00Z", "2027-01-13T00:00:00Z", "2027-01-13T00:01:00Z", null].map((end) => endsSoon(end, now))).toEqual([false, true, true, false, false]);
});
