import { describe, expect, it } from "vitest";
import { attemptFor, newlyDone, nextPoll, pageOf, priceWasTyped, timesTyped, productNeeds, startersFor, type ProductDraft } from "./assistant";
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

describe("attemptFor", () => {
  it("keeps the id while the same message is sent again", () => {
    const first = attemptFor(null, "72", ["a"]);
    expect(first.id).toMatch(/^[a-z0-9]{24}$/);
    expect(attemptFor(first, "72", ["a"]).id).toBe(first.id);
  });
  it("gives a changed message, or the same one after it was sent, a new id", () => {
    const first = attemptFor(null, "72", ["a"]);
    const ids = [attemptFor(first, "73", ["a"]), attemptFor(first, "72", ["b"]), attemptFor(null, "72", ["a"])].map((a) => a.id);
    expect(new Set([first.id, ...ids]).size).toBe(4);
  });
});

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

  it("counts how often a number was written", () => {
    expect(timesTyped(200, ["цемент М400, 200 мешков"])).toBe(1);
    expect(timesTyped(200, ["200 мешков по 200", "М200"])).toBe(2);
    expect(timesTyped(200, ["М200"])).toBe(0);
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

describe("the page beside the chat", () => {
  it.each([
    ["/products", { screen: "products" }],
    ["/products/new", { screen: "products" }],
    ["/products/p1", { screen: "product", id: "p1" }],
    ["/orders", { screen: "orders" }],
    ["/orders/o1/", { screen: "order", id: "o1" }],
    ["/", { screen: "other" }],
    ["/rfqs/r1", { screen: "other" }],
    ["/products/%D1%8F", { screen: "products" }],
  ])("reads %s", (path, page) => expect(pageOf(path)).toEqual(page));

  it("offers what fits the page", () => {
    expect(startersFor({ screen: "products" })).toEqual(["addProduct"]);
    expect(startersFor({ screen: "orders" })).toEqual(["whatsNew", "waiting"]);
    expect(startersFor({ screen: "order", id: "o1" })).toEqual(["moveOrder"]);
    expect(startersFor({ screen: "other" })).toEqual(["addProduct", "whatsNew"]);
    expect(startersFor({ screen: "product", id: "p1" })).toEqual(["addProduct", "whatsNew"]);
  });
});

it("asks every second for 20 seconds, then every three", () => {
  expect(nextPoll(1000, 1000)).toBe(1000);
  expect(nextPoll(1000, 20_999)).toBe(1000);
  expect(nextPoll(1000, 21_000)).toBe(3000);
});

it("names the cards that became done", () => {
  const chat = (...cards: [string, string][]) => ({ id: "c1", cards: cards.map(([id, status]) => ({ id, status })) });
  expect(newlyDone(chat(["a", "saving"], ["b", "done"]), chat(["a", "done"], ["b", "done"], ["c", "open"]))).toEqual(["a"]);
  // Saved before this screen opened: the page beside it already shows them.
  expect(newlyDone(null, chat(["a", "done"]))).toEqual([]);
  expect(newlyDone({ ...chat(), id: "other" }, chat(["a", "done"]))).toEqual([]);
});
