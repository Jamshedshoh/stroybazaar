import { prisma } from "@stroybazaar/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { judge, readRows, runReadingTest, summarize, type Row } from "../scripts/reading";
import { api, asked, cement, claudeWill, JPEG, mcpAddress, reset, says, scriptedAsk, staff, start, stop, supplier, uses } from "./helpers";

beforeAll(start);
afterAll(stop);
beforeEach(reset);

const row = (changes: Partial<Row> = {}): Row => ({
  file: "a.jpg", note: "72, 200 мешков", name: "Цемент М400", price: 72, unit: "мешок", subgroup: "Цементы", language: "ru", handwritten: false, ...changes,
});

describe("reading the sample list", () => {
  it("takes quotes, commas, semicolons, blank prices and Excel's byte mark", () => {
    expect(readRows('\ufefffile,note,name,price,unit,subgroup,language,handwritten\r\na.jpg,"72, 200 мешков",Цемент М400,"72,5",мешок,cements,ru,no\r\nb.jpg,,Рег,,,,tj,yes\r\n')).toEqual([
      row({ price: 72.5, subgroup: "cements" }),
      row({ file: "b.jpg", note: "", name: "Рег", price: null, unit: "", subgroup: "", language: "tj", handwritten: true }),
    ]);
    expect(readRows("file;note;name;price;unit;subgroup;language;handwritten\na.jpg;;Цемент;72,5;;;ru;\n")[0]!.price).toBe(72.5);
  });
  it("names a missing column", () => expect(() => readRows("file,name\na,b")).toThrow("note"));
});

describe("judging a card", () => {
  const card = { kind: "product" as const, draft: { ...cement, priceSource: "photo" as const, specs: {} }, path: [{ en: "Cements", ru: "Цементы", tj: "Сементҳо" }], unit: { en: "bag", ru: "мешок", tj: "халта" }, needs: [], similar: [] };
  it("is right by name, id or either language", () => {
    expect(judge(row(), card)).toEqual({ name: true, price: "right", unit: true, subgroup: true });
    expect(judge(row({ name: "семент м400", unit: "bag", subgroup: "cements" }), card)).toEqual({ name: true, price: "right", unit: true, subgroup: true });
  });
  it("tells a wrong price from a blank one", () => {
    expect(judge(row({ price: 75 }), card).price).toBe("wrong");
    expect(judge(row({ price: null }), card).price).toBe("wrong");
    expect(judge(row(), { ...card, draft: { ...card.draft, price: null } }).price).toBe("blank");
    expect(judge(row({ price: null }), { ...card, draft: { ...card.draft, price: null } }).price).toBe("right");
    expect(judge(row(), null)).toEqual({ name: false, price: "blank", unit: false, subgroup: false });
  });
});

it("runs the samples, adds up the results, saves nothing and cleans up after itself", async () => {
  const yard = await supplier("Yard");
  const farida = await staff("+992900000001", [yard]);
  const run = (maxUsd: number) =>
    runReadingTest({
      samples: [{ row: row(), photo: JPEG }, { row: row({ file: "b.jpg", price: 80, language: "tj", handwritten: true }), photo: JPEG }],
      models: ["claude-opus-5-6"], ask: scriptedAsk, mcpUrl: mcpAddress(), maxUsd, atOnce: 1,
      caller: { token: farida.token, supplierId: yard.id }, userId: farida.user.id,
    });
  const answer = [uses(["prepare_product", cement]), says("ok")] as const;
  claudeWill(...answer, ...answer);
  const results = await run(5);
  // By hand: two requests of 1,000 in and 100 out each cost $0.012; the second price, 80, was read as 72.
  const all = { rows: 2, name: 2, unit: 2, subgroup: 2, price: 1, priceBlank: 0, priceWrong: 1, failed: 0 };
  const [total, tajik, handwritten] = summarize(results);
  expect(total).toMatchObject({ model: "claude-opus-5-6", group: "all", ...all });
  expect(total!.usdEach).toBeCloseTo(0.012);
  expect(tajik).toMatchObject({ group: "Tajik", rows: 1, price: 0, priceWrong: 1 });
  expect(handwritten).toMatchObject({ group: "handwritten", rows: 1 });
  expect(api.seen.every((r) => r.method === "GET")).toBe(true);
  expect([await prisma.assistantConversation.count(), await prisma.assistantFile.count(), await prisma.assistantUsage.count()]).toEqual([0, 0, 0]);

  // Too little money left for another request: it asks nothing.
  asked.length = 0;
  const stopped = await run(0.1);
  expect(asked).toEqual([]);
  expect(stopped.map((r) => r.skipped)).toEqual([true, true]);
});

it("waits for the money set aside for other requests instead of skipping samples", async () => {
  const yard = await supplier("Yard");
  const farida = await staff("+992900000001", [yard]);
  const answer = (params: { messages: { role: string }[] }) => (params.messages.at(-1)!.role === "system" ? uses(["prepare_product", cement]) : says("ok"));
  claudeWill(...Array.from({ length: 8 }, () => answer));
  const results = await runReadingTest({
    samples: Array.from({ length: 4 }, () => ({ row: row(), photo: JPEG })),
    models: ["claude-opus-5-6"], mcpUrl: mcpAddress(), maxUsd: 0.5, atOnce: 4,
    // Slow enough for the samples to overlap.
    ask: async (params) => { await new Promise((done) => setTimeout(done, 300)); return scriptedAsk(params); },
    caller: { token: farida.token, supplierId: yard.id }, userId: farida.user.id,
  });
  expect(results.map((r) => [r.skipped, r.failure])).toEqual(Array(4).fill([false, null]));
});
