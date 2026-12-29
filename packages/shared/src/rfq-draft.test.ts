import { describe, expect, it } from "vitest";
import { rfqDraftItems } from "./rfq-draft";

const cement = { kind: "product", product: { id: "p-1" }, quantity: "50" } as const;
const osb = { kind: "custom", name: "OSB board", unit: "sheet", description: "12 mm", quantity: "7" } as const;

describe("rfqDraftItems", () => {
  it("sends products and typed items, skipping lines nothing was chosen for", () => {
    expect(rfqDraftItems([cement, { kind: "empty", quantity: "3" }, osb])).toEqual({
      ok: true,
      items: [
        { productId: "p-1", quantity: 50 },
        { name: "OSB board", unit: "sheet", description: "12 mm", quantity: 7 },
      ],
    });
  });

  it("sends what the line shows after a product was swapped for a typed item", () => {
    const swapped = { ...cement, ...osb };
    expect(rfqDraftItems([swapped])).toEqual({ ok: true, items: [{ name: "OSB board", unit: "sheet", description: "12 mm", quantity: 7 }] });
  });

  it("never drops a chosen item: a missing quantity, name or unit is reported", () => {
    expect(rfqDraftItems([osb, { ...cement, quantity: "" }])).toEqual({ ok: false, problem: "incomplete" });
    expect(rfqDraftItems([cement, { ...osb, unit: " " }])).toEqual({ ok: false, problem: "incomplete" });
    expect(rfqDraftItems([{ ...osb, name: "" }])).toEqual({ ok: false, problem: "incomplete" });
  });

  it("reports a request with nothing chosen", () => {
    expect(rfqDraftItems([{ kind: "empty", quantity: "" }])).toEqual({ ok: false, problem: "empty" });
  });
});
