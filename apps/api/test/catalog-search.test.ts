// Product type search on the real catalog (packages/db/catalog), the names suppliers search for.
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
  ((await http().get("/v1/catalog/types").query({ search }).expect(200)).body as { id: string }[]).map((t) => t.id);

describe("product type search on the real catalog", () => {
  it("finds Portland cement in Russian and Tajik, in any letter case and word order", async () => {
    for (const search of ["ПОРТЛАНД", "портландцемент", "сементи", "Сементи портланд", "цемент портланд", "portland cement", "cement portland"]) {
      expect(await found(search), search).toContain("portland-cement");
    }
  });

  it("folds the Tajik letters ӣ ӯ ҳ қ ғ ҷ", async () => {
    expect(await found("ОҲАКИ СОХТМОНӢ")).toEqual(["building-lime"]);
    expect(await found("БОЛОПӮШИ")).toEqual(["hollow-core-slab"]);
    expect(await found("ҲАЛҚАИ БЕТОНИИ")).toEqual(["concrete-ring"]);
    expect(await found("ҒӮЛА")).toEqual(["log"]);
    expect(await found("ГАҶИ СОХТМОНӢ")).toEqual(["building-gypsum"]);
  });

  it("needs every word to match and takes wildcards literally", async () => {
    expect(await found("цемент болт")).toEqual([]);
    expect(await found("%")).toEqual([]);
    expect(await found("_")).toEqual([]);
  });
});
