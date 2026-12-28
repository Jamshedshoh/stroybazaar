import { describe, expect, it } from "vitest";
import { COUNTRIES, COUNTRY_IDS, countryByPrefix, examplePhone, phoneCountries, phoneRefusal } from "./countries";

describe("sign-in countries", () => {
  it("Russian and Kazakh numbers are told apart", () => {
    expect(countryByPrefix("+77012345678")?.id).toBe("kz");
    expect(countryByPrefix("+79123456789")?.id).toBe("ru");
  });

  it("a US number is not Canadian", () => {
    expect(countryByPrefix("+12125550101")).toBeNull();
    expect(countryByPrefix("+14165550101")?.id).toBe("ca");
  });

  it("each example number is whole and its own country's", () => {
    for (const c of COUNTRIES) {
      expect([c.id, countryByPrefix(examplePhone(c))?.id]).toEqual([c.id, c.id]);
      expect([c.id, phoneRefusal(examplePhone(c), COUNTRY_IDS)]).toEqual([c.id, null]);
    }
  });

  it("refusals say why", () => {
    expect(phoneRefusal("+998901234567", ["tj"])).toEqual({ reason: "notAllowed", country: "uz" });
    expect(phoneRefusal("+99292555010", ["tj"])).toEqual({ reason: "incomplete", country: "tj" });
    expect(phoneRefusal("+12125550101", COUNTRY_IDS)).toEqual({ reason: "unknown" });
    expect(phoneRefusal("+992925550101", [])).toBeNull();
  });

  it("phone fields list Tajikistan first, then by name", () => {
    expect(phoneCountries(["ru", "xx", "uz"], "en").map((c) => c.id)).toEqual(["tj", "ru", "uz"]);
    expect(phoneCountries(["uz", "ru"], "ru").map((c) => c.id)).toEqual(["tj", "ru", "uz"]);
    expect(phoneCountries([], "ru")[0]).toEqual({ id: "tj", code: "+992", name: "Таджикистан", placeholder: "92 555 01 01" });
  });
});
