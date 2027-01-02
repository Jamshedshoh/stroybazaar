import { describe, expect, it } from "vitest";
import { isLate, needsSupplier, outsideRange, parsePrice, priceRange, priceStep } from "./delivery";

const at = (time: string) => new Date(`2026-12-30T${time}:00Z`);

describe("isLate", () => {
  it("allows 30 minutes after the promised time", () => {
    expect(isLate(at("14:00"), at("14:30"))).toBe(false);
    expect(isLate(at("14:00"), at("14:31"))).toBe(true);
    expect(isLate(at("14:00"), at("13:00"))).toBe(false);
  });
});

describe("the usual delivery price", () => {
  it("runs from the cheapest vehicle to the dearest", () => {
    expect(priceRange([150, 60, 700])).toEqual({ min: 60, max: 700 });
    expect(priceRange([])).toBeNull();
  });

  it("only points out a price outside it", () => {
    const range = { min: 60, max: 700 };
    expect([59.99, 60, 700, 700.01].map((price) => outsideRange(price, range))).toEqual([true, false, false, true]);
    expect(outsideRange(5000, null)).toBe(false);
  });

  it("is asked about once when it is unusual", () => {
    const range = { min: 60, max: 700 };
    expect(priceStep("99,5", range, null)).toEqual({ amount: 99.5, next: "send" });
    expect(priceStep("5000", range, null)).toEqual({ amount: 5000, next: "ask" });
    expect(priceStep("5000", range, 5000)).toEqual({ amount: 5000, next: "confirm" });
    // Another unusual price is a new question.
    expect(priceStep("6000", range, 5000)).toEqual({ amount: 6000, next: "ask" });
    expect(priceStep("5000", null, null)).toEqual({ amount: 5000, next: "send" });
    expect(priceStep("1.005", range, null)).toEqual({ amount: null, next: null });
  });

  it("is read as people type it", () => {
    expect(["250", " 99,5 ", "1 000.25", "0", "100000"].map(parsePrice)).toEqual([250, 99.5, 1000.25, 0, 100_000]);
    expect(["", "-1", "1.005", "abc", "100000.01", "1,000.5", "1e3"].map(parsePrice)).toEqual(Array(7).fill(null));
  });
});

describe("orders a supplier has something to do for", () => {
  it("are those with a next step, and those that need a delivery price", () => {
    const order = (nextStatus: string | null, state?: string) => ({ nextStatus, delivery: state ? { state } : null });
    expect([order("confirmed"), order(null, "needs_price"), order(null, "declined"), order("out_for_delivery", "accepted")].map(needsSupplier)).toEqual([true, true, true, true]);
    expect([order(null), order(null, "waiting_buyer"), order(null, "accepted")].map(needsSupplier)).toEqual([false, false, false]);
  });
});
