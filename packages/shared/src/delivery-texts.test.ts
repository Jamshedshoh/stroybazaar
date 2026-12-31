import { describe, expect, it } from "vitest";
import { deliveryErrorText, deliveryTexts } from "./delivery-texts";
import { LOCALES } from "./locales";

describe("deliveryTexts", () => {
  it("has the same texts and the same {names} in every language", () => {
    const names = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort();
    for (const locale of LOCALES) {
      expect(Object.keys(deliveryTexts[locale]).sort()).toEqual(Object.keys(deliveryTexts.en).sort());
      for (const [key, value] of Object.entries(deliveryTexts[locale])) {
        expect([key, value.trim().length > 0, names(value)]).toEqual([key, true, names(deliveryTexts.en[key as keyof typeof deliveryTexts.en])]);
      }
    }
  });
});

describe("deliveryErrorText", () => {
  it("names a delivery refusal in the person's language, and nothing else", () => {
    expect(deliveryErrorText("DRIVER_BUSY", "en")).toContain("another load");
    expect(deliveryErrorText("DRIVER_BUSY", "ru")).not.toBe(deliveryErrorText("DRIVER_BUSY", "en"));
    expect(deliveryErrorText("SOMETHING_ELSE", "en")).toBeNull();
    expect(deliveryErrorText("toString", "en")).toBeNull();
  });
});
