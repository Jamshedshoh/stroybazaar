import { describe, expect, it } from "vitest";
import { arrivalsClash, isLate, loadFit, notCoveredReady, outsideRange, parsePrice, priceRange, sortCandidates } from "./delivery";

const at = (time: string) => new Date(`2026-12-30T${time}:00Z`);

describe("isLate", () => {
  it("allows 30 minutes after the promised time", () => {
    expect(isLate(at("14:00"), at("14:30"))).toBe(false);
    expect(isLate(at("14:00"), at("14:31"))).toBe(true);
    expect(isLate(at("14:00"), at("13:00"))).toBe(false);
  });
});

describe("arrivalsClash", () => {
  it("needs 2 hours between two loads, either way round", () => {
    expect(arrivalsClash(at("14:00"), at("16:00"))).toBe(false);
    expect(arrivalsClash(at("14:00"), at("15:59"))).toBe(true);
    expect(arrivalsClash(at("15:59"), at("14:00"))).toBe(true);
  });
});

describe("loadFit", () => {
  const truck = { sizeMaxKg: 1500, capacityKg: 1500 };
  it("fits a load of the driver's size or smaller", () => {
    expect(loadFit({ sizeMaxKg: 1500, weightKg: 1500 }, truck)).toBe("ok");
    expect(loadFit({ sizeMaxKg: 300, weightKg: 200 }, truck)).toBe("ok");
  });
  it("is too small for a heavier load or a bigger size", () => {
    expect(loadFit({ sizeMaxKg: 1500, weightKg: 1000 }, { sizeMaxKg: 1500, capacityKg: 900 })).toBe("too_small");
    expect(loadFit({ sizeMaxKg: 5000, weightKg: 100 }, truck)).toBe("too_small");
  });
});

describe("sortCandidates", () => {
  const c = (id: string, arrive: string, rating: number | null, delivered: number) => ({ id, arriveAt: at(arrive).toISOString(), rating, delivered });
  const list = [c("new", "13:50", null, 0), c("best", "14:30", 4.9, 10), c("busy", "14:15", 4.2, 41), c("same", "14:15", 4.8, 5)];
  const ids = (by: "soonest" | "rating" | "deliveries") => sortCandidates(list, by).map((x) => x.id);

  it("puts the soonest first and settles ties by rating", () => expect(ids("soonest")).toEqual(["new", "same", "busy", "best"]));
  it("puts drivers without a rating after rated ones", () => expect(ids("rating")).toEqual(["best", "same", "busy", "new"]));
  it("puts the most deliveries first", () => expect(ids("deliveries")).toEqual(["busy", "best", "same", "new"]));
  it("leaves the given list as it was", () => {
    sortCandidates(list, "rating");
    expect(list[0]!.id).toBe("new");
  });
});

describe("saying delivery isn't covered", () => {
  const settings = { pickup: false, buyerDriver: false, driversOn: true, cities: ["dushanbe", "khujand"], pickups: [{ city: "dushanbe" }, { city: "khujand" }] };

  it("needs another way for buyers", () => {
    expect(notCoveredReady(settings)).toBe(false);
    expect(notCoveredReady({ ...settings, pickup: true })).toBe(true);
    expect(notCoveredReady({ ...settings, buyerDriver: true })).toBe(true);
  });

  it("doesn't count drivers that aren't switched on", () => {
    expect(notCoveredReady({ ...settings, buyerDriver: true, driversOn: false })).toBe(false);
  });

  it("needs a pickup address in every city served", () => {
    expect(notCoveredReady({ ...settings, pickup: true, pickups: [{ city: "dushanbe" }] })).toBe(false);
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

  it("is read as people type it", () => {
    expect(["250", " 99,5 ", "1 000.25", "0", "100000"].map(parsePrice)).toEqual([250, 99.5, 1000.25, 0, 100_000]);
    expect(["", "-1", "1.005", "abc", "100000.01", "1,000.5", "1e3"].map(parsePrice)).toEqual(Array(7).fill(null));
  });
});
