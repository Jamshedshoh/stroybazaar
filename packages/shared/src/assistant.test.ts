import { describe, expect, it } from "vitest";
import { priceWasTyped, productNeeds, type ProductDraft } from "./assistant";
import type { SubgroupField } from "./catalog";

const text = (s: string) => ({ en: s, ru: s, tj: s });

const draftWith = (changes: Partial<ProductDraft> = {}): ProductDraft => ({
  name: text("Cement M400"),
  attributes: text(""),
  subgroupId: "cements",
  unitId: "bag",
  specs: { grade: "m400" },
  classNote: null,
  price: 72,
  priceSource: "typed",
  stock: 200,
  photoId: null,
  ...changes,
});

const requiredGrade: SubgroupField = {
  key: "grade",
  family: "P1",
  fieldType: "single",
  unit: null,
  requirement: "required",
  condition: null,
  values: ["m400", "m500"],
  allowSuggestions: false,
  filter: true,
  shownOnPage: true,
  sortOrder: 1,
};

describe("priceWasTyped", () => {
  it.each([
    [72, "M400, 72 сомони, 200 мешков"],
    [72, "по 72сомони"],
    [72, "72с"],
    [72.5, "по 72,50"],
    [72.5, "72.5 сом."],
    [1500, "1 500 за тонну"],
    [1500, "1\u00a0500"],
    [1500, "1,500"],
    [1500, "1.5 тыс"],
    [1500, "1,5 ҳазор"],
    [400, "50 400"],
    [72, "цена:72"],
  ])("finds %s in «%s»", (price, typed) => expect(priceWasTyped(price, [typed])).toBe(true));

  it.each([
    [72, "M720 cement"],
    [400, "цемент М400"],
    [400, "ПФ-400"],
    [12, "арматура 12мм"],
    [7, "72"],
    [500, "1500"],
    [72, "семьдесят два"],
  ])("doesn't find %s in «%s»", (price, typed) => expect(priceWasTyped(price, [typed])).toBe(false));

  it("looks in every message", () => {
    expect(priceWasTyped(72, ["цемент М400", "72"])).toBe(true);
    expect(priceWasTyped(72, [])).toBe(false);
  });
});

describe("productNeeds", () => {
  it("is empty for a complete draft; zero stock is an answer", () => {
    expect(productNeeds(draftWith({ stock: 0 }), [requiredGrade])).toEqual([]);
  });

  it("names what is missing, in the form's order", () => {
    expect(productNeeds(draftWith({ price: null, stock: null }), [requiredGrade])).toEqual(["price", "stock"]);
    expect(productNeeds(draftWith({ specs: {} }), [requiredGrade])).toEqual(["spec:grade"]);
    expect(productNeeds(draftWith({ subgroupId: null, unitId: null }), [])).toEqual(["subgroup", "unit"]);
    expect(productNeeds(draftWith({ name: { en: "Cement", ru: " ", tj: "Семент" } }), [])).toEqual(["name"]);
  });

  it("counts a price that can't be saved as missing", () => {
    expect(productNeeds(draftWith({ price: 0 }), [])).toEqual(["price"]);
    expect(productNeeds(draftWith({ stock: 1.5 }), [])).toEqual(["stock"]);
  });

  it("wants a note in a catch-all subgroup", () => {
    expect(productNeeds(draftWith(), [], true)).toEqual(["classNote"]);
    expect(productNeeds(draftWith({ classNote: "Roof hooks" }), [], true)).toEqual([]);
  });
});
