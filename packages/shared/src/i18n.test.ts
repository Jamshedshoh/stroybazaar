import { describe, expect, it } from "vitest";
import { createTranslator } from "./i18n";

describe("createTranslator", () => {
  it("formats a YYYY-MM-DD day as that day in every time zone", () => {
    const { day } = createTranslator({}, "en");
    expect(day("2026-02-01")).toBe("Feb 1, 2026");
    expect(day("2026-12-31")).toBe("Dec 31, 2026");
  });
});
