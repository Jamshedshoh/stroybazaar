import { Prisma } from "@stroybazaar/db";
import type { ActiveDeal } from "@stroybazaar/server";
import { describe, expect, it } from "vitest";
import { dealUnitPrice, priceLines } from "../src/pricing";

const d = (value: number) => new Prisma.Decimal(value);
const cement = { id: "c", price: d(78), wholesaleTiers: [{ minQty: 100, pricePerUnit: d(72) }, { minQty: 500, pricePerUnit: d(68) }] };
const deal = (fields: Partial<ActiveDeal>): Map<string, ActiveDeal> =>
  new Map([["c", { campaignId: "k", kind: "percent", percent: null, salePrice: null, endsOn: "2026-02-14", title: {}, ...fields }]]);
const percent = (p: number) => deal({ kind: "percent", percent: p });
const fixed = (s: number) => deal({ kind: "fixedPrice", salePrice: d(s) });

describe("deal pricing", () => {
  it("a percent deal applies to the price the quantity reaches", () => {
    const { lines, total, saved } = priceLines([{ product: cement, quantity: 150 }], percent(15));
    expect(lines[0]).toMatchObject({ regularUnitPrice: d(72), unitPrice: d(61.2), campaignId: "k" });
    expect([total, saved]).toEqual([d(9180), d(1620)]);
    expect(priceLines([{ product: cement, quantity: 1 }], percent(15)).lines[0]!.unitPrice).toEqual(d(66.3));
    expect(dealUnitPrice(d(9.99), { kind: "percent", percent: 15, salePrice: null })).toEqual(d(8.49));
  });

  it("a fixed price never raises a cheaper tier, and then the line carries no campaign", () => {
    expect(priceLines([{ product: cement, quantity: 10 }], fixed(69)).lines[0]).toMatchObject({ unitPrice: d(69), campaignId: "k" });
    expect(priceLines([{ product: cement, quantity: 150 }], fixed(69)).lines[0]).toMatchObject({ unitPrice: d(69), campaignId: "k" });
    expect(priceLines([{ product: cement, quantity: 500 }], fixed(69)).lines[0]).toMatchObject({
      unitPrice: d(68),
      regularUnitPrice: d(68),
      campaignId: null,
    });
  });

  it("without a deal a line keeps the regular price and saves nothing", () => {
    const { lines, total, saved } = priceLines([{ product: cement, quantity: 2.5 }], new Map());
    expect(lines[0]).toMatchObject({ regularUnitPrice: d(78), unitPrice: d(78), campaignId: null });
    expect([total, saved]).toEqual([d(195), d(0)]);
  });
});
