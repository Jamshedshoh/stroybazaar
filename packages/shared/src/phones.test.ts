import { describe, expect, it } from "vitest";
import { isTajikPhone, TAJIK_ONLY_MESSAGE } from "./phones";

describe("Tajik phone numbers", () => {
  it("accepts +992 and nine digits only", () => {
    expect(isTajikPhone("+992925550101")).toBe(true);
    expect(isTajikPhone("+79161234567")).toBe(false);
    expect(isTajikPhone("+99292555010")).toBe(false); // 8 digits
    expect(isTajikPhone("+9929255501011")).toBe(false); // 10 digits
    expect(isTajikPhone("992925550101")).toBe(false);
  });

  it("says why another number is refused", () => {
    expect(TAJIK_ONLY_MESSAGE).toBe("Only Tajik phone numbers (+992) can be used for now");
  });
});
