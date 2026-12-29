import { describe, expect, it } from "vitest";
import { foldText, rankProducts, type SearchDoc } from "./product-search";

const c400: SearchDoc = { id: "c400", name: ["Portland cement M400", "Портландцемент М400", "Сементи М400"], other: ["Binders"] };
const c500: SearchDoc = { id: "c500", name: ["Portland cement M500", "Портландцемент М500", "Сементи М500"], other: ["Binders"] };
const brick: SearchDoc = { id: "brick", name: ["Brick", "Кирпич", "Хишт"], other: ["Wall materials"] };
const docs = [c400, c500, brick];

describe("rankProducts", () => {
  it("needs every word, in any order, and reads Latin letters in a grade as Cyrillic", () => {
    expect(rankProducts("цемент м400", docs)).toEqual(["c400"]); // Cyrillic м
    expect(rankProducts("M400 cement", docs)).toEqual(["c400"]); // Latin M
    expect(rankProducts("цемент болт", docs)).toEqual([]);
  });

  it("never guesses at a grade", () => {
    expect(rankProducts("м500", docs)).toEqual(["c500"]);
    expect(rankProducts("м450", docs)).toEqual([]);
  });

  it.each(["кирпчи", "кирпыч", "brik", "хишт", "ХИШТ"])("finds the brick for %s", (query) => {
    expect(rankProducts(query, docs)).toEqual(["brick"]);
  });

  it("doesn't guess at words shorter than four letters", () => {
    expect(rankProducts("брк", [{ id: "x", name: ["Брус"], other: [] }])).toEqual([]);
  });

  it("finds by the other fields, after matches by name", () => {
    expect(rankProducts("wall", docs)).toEqual(["brick"]);
    const paint: SearchDoc = { id: "a-paint", name: ["Paint"], other: ["For brick"] };
    expect(rankProducts("brick", [paint, brick])).toEqual(["brick", "a-paint"]);
  });

  it("puts exact words before typos", () => {
    const near: SearchDoc = { id: "a", name: ["Trick"], other: [] };
    expect(rankProducts("brick", [near, brick])).toEqual(["brick", "a"]);
  });

  it("finds nothing for text without letters or digits", () => {
    expect(rankProducts("%", docs)).toEqual([]);
    expect(rankProducts("", docs)).toEqual([]);
  });

  it.each([
    ["арматура 12мм", "Арматура А500С, 12 мм"],
    ["rebar 12mm", "Rebar A500C, 12 mm"],
    ["цемент 50кг", "Портландцемент М400, 50 кг"],
    ["пф115", "Эмаль ПФ-115"],
    ["pf115", "Enamel PF-115"],
  ])("finds a size or grade typed without its space or hyphen: %s", (query, name) => {
    expect(rankProducts(query, [{ id: "x", name: [name], other: [] }])).toEqual(["x"]);
  });

  it("keeps sizes typed that way exact", () => {
    const rebar: SearchDoc = { id: "x", name: ["Арматура 12 мм"], other: [] };
    expect(rankProducts("14мм", [rebar])).toEqual([]);
    expect(rankProducts("2мм", [rebar])).toEqual([]);
  });

  it("puts an exact match elsewhere before a typo in the name", () => {
    const paint: SearchDoc = { id: "paint", name: ["Краска белая"], other: [] };
    const tap: SearchDoc = { id: "tap", name: ["Смеситель для кухни"], other: ["Кран"] };
    expect(rankProducts("кран", [paint, tap])).toEqual(["tap", "paint"]);
  });

  it("respects the limit", () => {
    expect(rankProducts("cement", docs)).toHaveLength(2);
    expect(rankProducts("cement", docs, 1)).toHaveLength(1);
  });
});

it("foldText folds Tajik letters and ё", () => {
  expect(foldText("ҒҲҚӮӢҶЁ")).toBe("гхкуиче");
});
