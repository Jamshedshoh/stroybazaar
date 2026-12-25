// The catalog documents the owner reviews before approving a batch (docs/catalog, `pnpm catalog:docs`).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { renderCatalogDocs } from "@stroybazaar/db";
import { describe, expect, it } from "vitest";
import { SOURCES } from "./catalog-sources";

const FIXTURE = resolve(import.meta.dirname, "../../../packages/db/catalog-fixture");
const CATALOG = resolve(import.meta.dirname, "../../../packages/db/catalog");
const DOCS = resolve(import.meta.dirname, "../../../docs/catalog");

/** Every file under `dir`, by path relative to it, line endings as generated. */
const filesIn = (dir: string): Record<string, string> =>
  Object.fromEntries(
    (readdirSync(dir, { recursive: true, withFileTypes: true }) as import("node:fs").Dirent[])
      .filter((e) => e.isFile())
      .map((e) => [relative(dir, join(e.parentPath, e.name)).replace(/\\/g, "/"), readFileSync(join(e.parentPath, e.name), "utf8").replace(/\r\n/g, "\n")]),
  );

/** The tree line naming `key`, and how deep it sits (4 characters a level). */
function treeLine(tree: string, key: string) {
  const line = tree.split("\n").find((l) => l.includes(`[${key}]`));
  if (!line) throw new Error(`no tree line for ${key}`);
  return { line, depth: line.search(/[\p{L}\p{N}]/u) / 4 };
}

describe("the generated catalog documents", () => {
  it("renders the fixture tree with every level, categories in order.yaml's order, and the catch-all marked", () => {
    const tree = renderCatalogDocs(FIXTURE)["tree.md"]!;

    expect(treeLine(tree, "building")).toMatchObject({ depth: 0, line: expect.stringContaining("Building Materials · Стройматериалы · Масолеҳи сохтмон") });
    expect(treeLine(tree, "cement").depth).toBe(1);
    expect(treeLine(tree, "cements")).toMatchObject({ depth: 2, line: expect.stringContaining("Cements · Цементы · Сементҳо") });
    expect(treeLine(tree, "cements").line).toContain("pass-through");
    expect(treeLine(tree, "other-building").line).toContain("catch-all");
    expect(tree.indexOf("[building]")).toBeLessThan(tree.indexOf("[floors]"));
    expect(tree.indexOf("[floors]")).toBeLessThan(tree.indexOf("[hardware]"));
    expect(treeLine(tree, "shortcut-cement").line).toContain("→ [cement]");
    // Batch 2 is not approved in the fixture.
    expect(tree).not.toContain("[wall-paint]");
  });

  it("renders a subgroup's spec table with merged labels and requirements", () => {
    const floors = renderCatalogDocs(FIXTURE)["subgroups/floors.md"]!;
    const section = floors.slice(floors.indexOf("[ceramic-porcelain]"), floors.indexOf("[wall-tiles]"));

    expect(section).toContain("| Priority | Label | Requirement | Field type | Values | Listing/Filter |");
    // From the category, the group and the subgroup itself, by family.
    const rows = section.split("\n").filter((l) => /^\| P\d/.test(l));
    expect(rows).toEqual([
      "| P2 | Material | recommended | single choice | Porcelain stoneware | Listing |",
      "| P2 | Finish | required | single choice | Matte, Polished | Both |",
      "| P3 | Application | recommended | multiple choice | Floor, Wall, Roof | Both |",
      "| P4 | Slip resistance | conditional: when Application is Floor | single choice | R9, R10, R11 | Both |",
      "| P4 | Frost resistant | optional | yes/no | — | Both |",
      "| P5 | Thickness | required | number, mm | — | Both |",
    ]);
  });

  it("classifies each of the brief's supplier examples or names the batch it comes in", () => {
    const examples = renderCatalogDocs(CATALOG)["examples.md"]!;
    const sections = examples.split("\n## ").slice(1);
    expect(sections).toHaveLength(21);
    expect(sections.filter((s) => !/Classified as \*\*.+\*\* \[[a-z0-9-]+\]|batch \d, /.test(s)).map((s) => s.split("\n")[0])).toEqual([]);
    expect(examples).toContain("Classified as **Cement** [cements]");
    expect(examples).toContain("Not in the approved catalog yet: batch 3, Fastening & Joining");
  });

  it("coverage lists every source category from the brief", () => {
    const coverage = renderCatalogDocs(CATALOG)["coverage.md"]!;
    for (const names of Object.values(SOURCES)) {
      expect(names.filter((name) => !coverage.includes(`| ${name} |`))).toEqual([]);
    }
    expect(coverage).toMatch(/\| Paint \| `paint` \| 1 \| \d+ \| in the catalog \|/);
    // An industrial category merged into a home one counts as the home category's batch-3 groups.
    expect(coverage).toMatch(/\| Hardware \| `hardware` \| 3 \(industrial groups\) \| \d+ \| written, awaiting approval \|/);
    expect(coverage).toMatch(/\| Abrading & Polishing \| `abrading-polishing` \| 3 \| \d+ \| written, awaiting approval \|/);
    // Batch 5 wrote the last source categories: no gaps are left.
    expect(coverage).toContain("0 planned for a later batch (the gaps)");
    expect(coverage).not.toContain("| planned |");
  });

  it("matches the committed docs/catalog (run pnpm catalog:docs after changing the catalog)", () => {
    expect(existsSync(DOCS)).toBe(true);
    expect(filesIn(DOCS)).toEqual(renderCatalogDocs(CATALOG));
  });
});
