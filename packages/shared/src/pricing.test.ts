import { describe, expect, it } from "vitest";
import { startingTotal } from "./pricing";

describe("startingTotal", () => {
  it("starts a quote from the catalog estimate", () => {
    expect(startingTotal(7199.6, [{ custom: false }])).toBe(7200);
  });
  it("leaves the total empty when an item isn't in the catalog: the estimate misses it", () => {
    expect(startingTotal(7200, [{ custom: false }, { custom: true }])).toBeNull();
  });
  it("leaves the total empty without an estimate", () => {
    expect(startingTotal(0, [{ custom: false }])).toBeNull();
  });
});
