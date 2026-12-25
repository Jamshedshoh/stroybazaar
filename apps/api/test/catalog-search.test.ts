// Subgroup search on the real catalog (packages/db/catalog), the names suppliers search for.
import { resolve } from "node:path";
import { importCatalog, prisma } from "@stroybazaar/db";
import { beforeAll, describe, expect, it } from "vitest";
import { http, resetDatabase } from "./helpers";

const CATALOG = resolve(import.meta.dirname, "../../../packages/db/catalog");

beforeAll(async () => {
  await resetDatabase();
  await importCatalog(prisma, { dir: CATALOG });
});

const found = async (search: string) =>
  ((await http().get("/v1/catalog/subgroups").query({ search }).expect(200)).body as { id: string }[]).map((s) => s.id);

describe("subgroup search on the real catalog", () => {
  it("finds Cement in every language, letter case and word order, and by a kind of cement", async () => {
    for (const search of ["ЦЕМЕНТ", "цемент", "Семент", "cement", "стройматериалы цемент", "портландцемент", "цемент М500"]) {
      expect(await found(search), search).toContain("cements");
    }
  });

  it("ranks subgroups named by every word above those found through a kind", async () => {
    // "Порошок" (powder) is a product form many subgroups offer; the name match comes first.
    const lime = await found("известь");
    expect(lime[0]).toBe("binders");
  });

  it("folds the Tajik letters ӣ ӯ ҳ қ ғ ҷ", async () => {
    expect(await found("ОҲАК ВА ГАҶ")).toContain("binders");
    expect(await found("БОМПӮШИИ НАРМ")).toContain("soft-roofing");
    expect(await found("СИМИ ҚУВВА")).toContain("power-cable");
    expect(await found("МАҲСУЛОТИ БЕТОНӢ")).toContain("concrete-products");
    expect(await found("БОЛҒАҲО")).toContain("striking-tools");
  });

  it("needs every word to match and takes wildcards literally", async () => {
    expect(await found("цемент болт")).toEqual([]);
    expect(await found("%")).toEqual([]);
    expect(await found("_")).toEqual([]);
  });
});
