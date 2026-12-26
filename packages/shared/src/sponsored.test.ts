import { describe, expect, it } from "vitest";
import { pinFirst, safeRedirectPath } from "./sponsored";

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

describe("safeRedirectPath", () => {
  it("keeps a path on this site, with its query and fragment", () => {
    expect(safeRedirectPath("/products/abc")).toBe("/products/abc");
    expect(safeRedirectPath("/deals/x?y=1#z")).toBe("/deals/x?y=1#z");
    expect(safeRedirectPath("/каталог")).toBe("/%D0%BA%D0%B0%D1%82%D0%B0%D0%BB%D0%BE%D0%B3");
  });

  it("sends anything that leaves the site, or isn't a path, home", () => {
    for (const to of [null, undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "/\t\\evil.example", "javascript:alert(1)", "http://[::1"]) {
      expect([to, safeRedirectPath(to)]).toEqual([to, "/"]);
    }
  });
});

