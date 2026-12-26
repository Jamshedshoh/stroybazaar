import { describe, expect, it } from "vitest";
import { pinFirst } from "./sponsored";

describe("pinFirst", () => {
  it("moves pinned items that are listed to the top, once, and drops the rest", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(
      pinFirst(items, [
        { bookingId: "k1", productId: "c" },
        { bookingId: "k2", productId: "x" },
        { bookingId: "k3", productId: "c" },
      ]),
    ).toEqual([
      { item: { id: "c" }, bookingId: "k1" },
      { item: { id: "a" }, bookingId: null },
      { item: { id: "b" }, bookingId: null },
    ]);
    expect(pinFirst(items, [])).toEqual(items.map((item) => ({ item, bookingId: null })));
  });

  it("keeps the pinned order", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(pinFirst(items, [{ bookingId: "k1", productId: "b" }, { bookingId: "k2", productId: "a" }]).map((r) => r.item.id)).toEqual(["b", "a", "c"]);
  });
});
