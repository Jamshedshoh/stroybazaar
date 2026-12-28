import { describe, expect, it } from "vitest";
import { countrySettingRows, unreachedCountries } from "./country-settings";

const row = (rows: ReturnType<typeof countrySettingRows>, id: string) => rows.find((r) => r.id === id)!;

describe("the sign-in countries on admin Settings", () => {
  it("lists every country, Tajikistan first", () => {
    const rows = countrySettingRows({ allowed: ["tj"], reach: ["tj"], own: "tj", locale: "en" });
    expect(rows).toHaveLength(11);
    expect(rows[0]).toMatchObject({ id: "tj", code: "+992", name: "Tajikistan" });
  });

  it("Tajikistan and your own country are on and can't be unticked", () => {
    const rows = countrySettingRows({ allowed: ["tj", "uz"], reach: ["tj", "uz"], own: "uz", locale: "en" });
    expect(row(rows, "tj")).toMatchObject({ checked: true, disabled: true, note: "always" });
    expect(row(rows, "uz")).toMatchObject({ checked: true, disabled: true, note: "own" });
  });

  it("a country no provider reaches can't be ticked", () => {
    const rows = countrySettingRows({ allowed: ["tj"], reach: ["tj"], own: "tj", locale: "en" });
    expect(row(rows, "ca")).toMatchObject({ checked: false, disabled: true, note: "unreached" });
  });

  it("a reached country can be ticked", () => {
    const rows = countrySettingRows({ allowed: ["tj"], reach: ["tj", "ca"], own: null, locale: "en" });
    expect(row(rows, "ca")).toMatchObject({ checked: false, disabled: false, note: null });
  });

  it("a country left on after its provider went keeps its tick and warns", () => {
    const rows = countrySettingRows({ allowed: ["tj", "uz"], reach: ["tj"], own: "tj", locale: "en" });
    expect(row(rows, "uz")).toMatchObject({ checked: true, disabled: false, note: "unreachedOn" });
  });

  it("reach unknown: countries that are off can't be ticked", () => {
    const rows = countrySettingRows({ allowed: ["tj", "uz"], reach: null, own: "tj", locale: "en" });
    expect(row(rows, "ru")).toMatchObject({ checked: false, disabled: true, note: "reachUnknown" });
    expect(row(rows, "uz")).toMatchObject({ checked: true, disabled: false, note: "reachUnknown" });
  });
});

describe("the warning on Messages", () => {
  it("names the allowed countries no SMS reaches", () => {
    expect(unreachedCountries(["tj", "uz", "ca"], ["tj"])).toEqual(["uz", "ca"]);
  });

  it("is quiet when the main provider reaches every allowed country", () => {
    expect(unreachedCountries(["tj", "uz"], ["tj", "uz", "kz", "ru", "ca"])).toEqual([]);
  });
});
