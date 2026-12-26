import { describe, expect, it } from "vitest";
import { addDays, daysInclusive, tajikToday } from "./dates";

describe("Tajikistan dates", () => {
  it("tajikToday turns over at 19:00 UTC", () => {
    expect(tajikToday(new Date("2026-02-14T18:59:59Z"))).toBe("2026-02-14");
    expect(tajikToday(new Date("2026-02-14T19:00:00Z"))).toBe("2026-02-15");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysInclusive("2026-02-01", "2026-02-14")).toBe(14);
    expect(daysInclusive("2026-02-14", "2026-02-14")).toBe(1);
  });
});
