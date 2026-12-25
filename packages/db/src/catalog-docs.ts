// The catalog as documents for people (the categorization brief's Part 9 deliverables): the owner reads
// them before approving a batch, and they are generated from the same files the import reads, so
// they can't drift from what suppliers and buyers get. Written to docs/catalog by `pnpm catalog:docs`.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readCatalog, type CatalogRows, type LabelRow, type NodeRow, type SubgroupLabelRow, type ValueRow } from "./catalog-files";

type Localized = { en: string; ru: string; tj: string };

const FAMILIES: Record<LabelRow["family"], string> = {
  P1: "P1 Product identity",
  P2: "P2 Material & composition",
  P3: "P3 Application & usage",
  P4: "P4 Performance & properties",
  P5: "P5 Technical classification & specifications",
  P6: "P6 Standards & certification",
};

/**
 * The brief's supplier examples (Part 9, item 7) and the subgroup each is classified in. An example
 * whose category comes in a later batch names that batch and category (CHANGELOG.md).
 */
const EXAMPLES: { name: string; subgroup?: string; note?: string; planned?: { batch: number; category: string } }[] = [
  { name: "Portland cement", subgroup: "cements" },
  { name: "Concrete mix", subgroup: "dry-mixes", note: "Bagged dry concrete mix (пескобетон); ready-mixed concrete is its own subgroup." },
  { name: "Lumber", subgroup: "boards-beams" },
  { name: "Plywood", subgroup: "wood-panels-all" },
  { name: "Roofing shingles", subgroup: "soft-roofing" },
  { name: "Porcelain tile", subgroup: "ceramic-porcelain" },
  { name: "Vinyl flooring", subgroup: "vinyl-linoleum-all" },
  { name: "Paint", subgroup: "wall-ceiling-paint" },
  { name: "PVC pipe", subgroup: "drain-pipes", note: "PVC is sold here as drain pipe; water pipes are PP-R, PE or metal-plastic." },
  { name: "Copper fittings", planned: { batch: 3, category: "Pipe, Tubing, Hose & Fittings" }, note: "Household plumbing here uses brass threaded fittings (Plumbing › Pipes & fittings › Pipe fittings [fittings])." },
  { name: "THHN wire", subgroup: "power-cable", note: "THHN is a US wire; the single-core building wire sold here is PuGV." },
  { name: "Circuit breakers", subgroup: "protective-devices" },
  { name: "HVAC filters", subgroup: "hvac-filters", planned: { batch: 4, category: "Filtering" } },
  { name: "Hex bolts", subgroup: "bolts", planned: { batch: 3, category: "Fastening & Joining" } },
  { name: "Anchors", subgroup: "anchors", planned: { batch: 3, category: "Fastening & Joining" } },
  { name: "Power tools", subgroup: "drills-drivers" },
  { name: "Safety glasses", subgroup: "eye-face-protection", planned: { batch: 4, category: "Safety Supplies" } },
  { name: "Work gloves", subgroup: "work-gloves", planned: { batch: 4, category: "Safety Supplies" } },
  { name: "Ladders", subgroup: "wheelbarrows-ladders" },
  { name: "Pumps", subgroup: "pumps" },
  { name: "Industrial bearings", subgroup: "bearings-all", planned: { batch: 3, category: "Power Transmission" } },
];

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");
const names = (n: Localized) => [n.en, n.ru, n.tj].join(" · ");
const row = (cells: (string | number)[]) => `| ${cells.map((c) => cell(String(c))).join(" | ")} |`;
const table = (head: string[], rows: string[]) => [row(head), row(head.map(() => "---")), ...rows].join("\n");

/** Lookups over one read of the catalog files. */
class Catalog {
  readonly byId: Map<string, NodeRow>;
  readonly children = new Map<string | null, NodeRow[]>();
  readonly labels: Map<string, LabelRow>;
  readonly values = new Map<string, ValueRow[]>();
  readonly subgroupLabels = new Map<string, SubgroupLabelRow[]>();

  constructor(readonly rows: CatalogRows) {
    this.byId = new Map(rows.nodes.map((n) => [n.id, n]));
    for (const node of rows.nodes) this.children.set(node.parentId, [...(this.children.get(node.parentId) ?? []), node]);
    for (const list of this.children.values()) list.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    this.labels = new Map(rows.labels.map((l) => [l.id, l]));
    for (const value of rows.values) this.values.set(value.labelId, [...(this.values.get(value.labelId) ?? []), value]);
    for (const list of this.values.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    for (const t of rows.subgroupLabels) this.subgroupLabels.set(t.subgroupId, [...(this.subgroupLabels.get(t.subgroupId) ?? []), t]);
  }

  kids = (id: string | null) => this.children.get(id) ?? [];

  /** Every node under `id`, in tree order. */
  under(id: string): NodeRow[] {
    return this.kids(id).flatMap((n) => [n, ...this.under(n.id)]);
  }

  /** Subgroups to classify products in: not shortcuts. */
  subgroupsUnder = (id: string) => this.under(id).filter((n) => n.level === "subgroup" && !n.linkToId);

  ancestors(node: NodeRow): NodeRow[] {
    const chain: NodeRow[] = [];
    for (let p = node.parentId ? this.byId.get(node.parentId) : undefined; p; p = p.parentId ? this.byId.get(p.parentId) : undefined) chain.unshift(p);
    return chain;
  }

  valueName(labelId: string, key: string) {
    return this.values.get(labelId)?.find((v) => v.key === key)?.name.en ?? key;
  }

  /** A subgroup's labels in the order its products' pages show them: by family, then the subgroup's order. */
  specRows(subgroupId: string): SubgroupLabelRow[] {
    return [...(this.subgroupLabels.get(subgroupId) ?? [])].sort(
      (a, b) => this.labels.get(a.labelId)!.family.localeCompare(this.labels.get(b.labelId)!.family) || a.sortOrder - b.sortOrder,
    );
  }
}

const FIELD_TYPE: Record<LabelRow["fieldType"], string> = {
  single: "single choice",
  multi: "multiple choice",
  number: "number",
  boolean: "yes/no",
  text: "text",
};

const use = (t: Pick<SubgroupLabelRow, "filter" | "shownOnPage">) =>
  t.shownOnPage && t.filter ? "Both" : t.shownOnPage ? "Listing" : t.filter ? "Filter" : "Internal";

function specTable(c: Catalog, subgroupId: string): string {
  const rows = c.specRows(subgroupId).map((t) => {
    const label = c.labels.get(t.labelId)!;
    const requirement =
      t.requirement === "conditional" && t.conditionLabel
        ? `conditional: when ${c.labels.get(t.conditionLabel)?.name.en ?? t.conditionLabel} is ${c.valueName(t.conditionLabel, t.conditionValue ?? "")}`
        : t.requirement;
    const fieldType = label.fieldType === "number" ? `number, ${label.unit}` : FIELD_TYPE[label.fieldType];
    let values = "—";
    if (label.fieldType === "single" || label.fieldType === "multi") {
      const all = c.values.get(label.id) ?? [];
      values =
        !t.values.length && all.length > 12
          ? `any of its ${all.length} values (see labels.md)`
          : (t.values.length ? t.values.map((k) => c.valueName(label.id, k)) : all.map((v) => v.name.en)).join(", ");
    }
    return row([label.family, label.name.en, requirement, fieldType, values, use(t)]);
  });
  if (!rows.length) return "No labels: suppliers describe it in the name and description.";
  return table(["Priority", "Label", "Requirement", "Field type", "Values", "Listing/Filter"], rows);
}

function renderTree(c: Catalog): string {
  const lines: string[] = [];
  const draw = (node: NodeRow, prefix: string, last: boolean, root: boolean) => {
    const parent = node.parentId ? c.byId.get(node.parentId) : undefined;
    const tags = [
      parent && node.batch !== parent.batch && `batch ${node.batch}`,
      node.passThrough && "pass-through",
      node.fallback && "catch-all",
      node.needsReview.some((l) => l !== "tj") && `⚑ check ${node.needsReview.filter((l) => l !== "tj").join(", ")}`,
    ].filter(Boolean);
    const link = node.linkToId ? ` → [${node.linkToId}]` : "";
    lines.push(`${root ? "" : `${prefix}${last ? "└── " : "├── "}`}${names(node.name)} [${node.id}]${link}${tags.length ? ` · ${tags.join(" · ")}` : ""}`);
    const kids = c.kids(node.id);
    const next = root ? "" : `${prefix}${last ? "    " : "│   "}`;
    kids.forEach((kid, i) => draw(kid, next, i === kids.length - 1, false));
  };
  c.kids(null).forEach((category, i) => {
    if (i) lines.push("");
    draw(category, "", true, true);
  });
  const count = (level: NodeRow["level"]) => c.rows.nodes.filter((n) => n.level === level && !n.linkToId).length;
  const shortcuts = c.rows.nodes.filter((n) => n.linkToId).length;
  const tj = c.rows.nodes.filter((n) => n.needsReview.includes("tj")).length;
  return [
    "# Catalog tree",
    "",
    "Category → Group → Subgroup; a product is listed in a subgroup. Each line: English · Русский · Тоҷикӣ [id].",
    "`pass-through`: a level buyers skip because it adds nothing (a group with one subgroup lists its products itself).",
    "`catch-all`: the category's \"Other\" subgroup; a supplier who picks it says what the product is, and it goes to the",
    "catalog team. `→ [id]`: a shortcut to a node elsewhere. `⚑ check`: a name to check in that language.",
    "`batch N`: comes in that batch, later than the level above it.",
    "",
    row(["Categories", "Groups", "Subgroups", "Shortcuts", "Tajik names to review"]),
    row(["---", "---", "---", "---", "---"]),
    row([count("category"), count("group"), count("subgroup"), shortcuts, `${tj} of ${c.rows.nodes.length}`]),
    "",
    "```",
    ...lines,
    "```",
    "",
  ].join("\n");
}

function renderLabels(c: Catalog): string {
  const usedBy = new Map<string, { subgroups: number; filters: number }>();
  for (const t of c.rows.subgroupLabels) {
    const u = usedBy.get(t.labelId) ?? { subgroups: 0, filters: 0 };
    usedBy.set(t.labelId, { subgroups: u.subgroups + 1, filters: u.filters + (t.filter ? 1 : 0) });
  }
  const sections = (Object.keys(FAMILIES) as LabelRow["family"][]).map((family) => {
    const rows = c.rows.labels
      .filter((l) => l.family === family)
      .map((l) =>
        row([
          l.name.en,
          `\`${l.id}\``,
          FIELD_TYPE[l.fieldType],
          l.unit ?? "—",
          (c.values.get(l.id) ?? []).map((v) => v.name.en).join(", ") || "—",
          l.allowSuggestions ? "yes" : "no",
          usedBy.get(l.id)?.subgroups ?? 0,
          usedBy.get(l.id)?.filters ?? 0,
          l.description?.en ?? "",
        ]),
      );
    return [`## ${FAMILIES[family]}`, "", table(["Label", "Key", "Field type", "Unit", "Values", "Suggestions", "Subgroups", "Filter in", "Notes"], rows)].join("\n");
  });
  return [
    "# Label catalog (P1–P6)",
    "",
    "Every label and its approved values. Suggestions: whether a supplier may type a value the list lacks (it waits for",
    "the catalog team). Subgroups: how many subgroups use the label; Filter in: in how many of them buyers filter by it.",
    "",
    ...sections.flatMap((s) => [s, ""]),
  ].join("\n");
}

/** A subgroup's heading: its group and itself. */
function subgroupHeading(c: Catalog, node: NodeRow) {
  const path = c.ancestors(node).filter((n) => n.level === "group");
  return [...path.map((n) => n.name.en), node.name.en].join(" › ");
}

function renderSubgroups(c: Catalog, category: NodeRow): string {
  const sections = c
    .under(category.id)
    .filter((n) => n.level === "subgroup")
    .map((node) => {
      const head = `## ${subgroupHeading(c, node)} [${node.id}]`;
      if (node.linkToId) return [head, "", `A shortcut to [${node.linkToId}]; its specification is there.`].join("\n");
      const notes = node.fallback ? ["The catch-all subgroup: a supplier who picks it says what the product is in a class note.", ""] : [];
      return [head, "", `${names(node.name)}`, "", ...notes, specTable(c, node.id)].join("\n");
    });
  return [`# ${category.name.en}: subgroup specifications`, "", `${names(category.name)} [${category.id}]`, "", ...sections.flatMap((s) => [s, ""])].join("\n");
}

function renderFilters(c: Catalog): string {
  const kind = (label: LabelRow) =>
    label.fieldType === "number" ? `range, ${label.unit}` : label.fieldType === "boolean" ? "yes/no" : label.fieldType === "text" ? "text" : "any of";
  const categories = c.rows.nodes.filter((n) => n.level === "category");
  const sections = categories.map((category) => {
    const rows = c.subgroupsUnder(category.id).map((subgroup) => {
      const specs = c.specRows(subgroup.id);
      const pick = (want: string) =>
        specs
          .filter((t) => use(t) === want || (want === "Filter" && use(t) === "Both"))
          .map((t) => {
            const label = c.labels.get(t.labelId)!;
            return want === "Filter" ? `${label.name.en} (${kind(label)})` : label.name.en;
          })
          .join(", ") || "—";
      return row([`${subgroup.name.en} [${subgroup.id}]`, pick("Filter"), pick("Listing"), pick("Internal")]);
    });
    return [`## ${category.name.en}`, "", table(["Subgroup", "Buyer filters", "Listing only", "Internal"], rows)].join("\n");
  });
  return [
    "# Buyer filter mapping",
    "",
    "Which labels buyers filter by in each subgroup, which only show on the product page (supplier listing",
    "fields), and which are internal. Buyers also filter every list by price and by the suppliers serving their city.",
    "A filter shows on a list only when its products use it.",
    "",
    ...sections.flatMap((s) => [s, ""]),
  ].join("\n");
}

function renderExamples(c: Catalog): string {
  const sections = EXAMPLES.map((example) => {
    const node = example.subgroup ? c.byId.get(example.subgroup) : undefined;
    if (!node) {
      const where = example.planned ? `batch ${example.planned.batch}, ${example.planned.category}` : "a later batch";
      return [`## ${example.name}`, "", `Not in the approved catalog yet: ${where} (see changelog.md).`, ...(example.note ? ["", example.note] : [])].join("\n");
    }
    const path = [...c.ancestors(node).filter((n) => !n.passThrough), node].map((n) => n.name.en).join(" › ");
    return [
      `## ${example.name}`,
      "",
      `Classified as **${node.name.en}** [${node.id}]: ${path}.`,
      ...(example.note ? ["", example.note] : []),
      "",
      "What the supplier fills in:",
      "",
      specTable(c, node.id),
    ].join("\n");
  });
  return [
    "# Supplier examples",
    "",
    "The products the brief asks to work through (Part 9, item 7): the subgroup each is classified in and the labels",
    "its supplier fills in. A supplier also picks the unit it is sold in, and writes the title and description.",
    "",
    ...sections.flatMap((s) => [s, ""]),
  ].join("\n");
}

/** The change log's source tables (sections A and B) as rows: source name, what it becomes, batch. */
function sourceRows(changelog: string): { section: string; rows: { name: string; becomes: string; batch: string }[] }[] {
  const out: { section: string; rows: { name: string; becomes: string; batch: string }[] }[] = [];
  let current: (typeof out)[number] | null = null;
  for (const line of changelog.split("\n")) {
    if (line.startsWith("## ")) {
      current = /^## [AB]\. /.test(line) ? { section: line.slice(3).trim(), rows: [] } : null;
      if (current) out.push(current);
      continue;
    }
    if (!current || !line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((s) => s.trim());
    if (cells.length < 3 || cells[0] === "Source name" || /^-+$/.test(cells[0]!)) continue;
    current.rows.push({ name: cells[0]!, becomes: cells[1]!, batch: cells[2]! });
  }
  return out;
}

function renderCoverage(c: Catalog, all: Catalog, changelog: string | null): string {
  if (changelog === null) return "# Coverage\n\nNo CHANGELOG.md in this catalog folder.\n";
  const counts = { in: 0, written: 0, planned: 0 };
  const sections = sourceRows(changelog).map(({ section, rows }) => {
    const lines = rows.map((r) => {
      const id = [...r.becomes.matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]!).find((key) => all.byId.get(key)?.level === "category");
      const status = id && c.byId.has(id) ? "in the catalog" : id ? "written, awaiting approval" : "planned";
      counts[status === "in the catalog" ? "in" : status === "planned" ? "planned" : "written"]++;
      return row([r.name, id ? `\`${id}\`` : "—", r.batch, id ? all.subgroupsUnder(id).length : 0, status]);
    });
    return [`## ${section}`, "", table(["Source category", "Catalog id", "Batch", "Subgroups", "Status"], lines)].join("\n");
  });
  const categories = c.rows.nodes.filter((n) => n.level === "category");
  const perCategory = categories.map((category) => {
    const under = c.under(category.id).filter((n) => !n.linkToId);
    const level = (l: NodeRow["level"]) => under.filter((n) => n.level === l).length;
    return row([category.name.en, `\`${category.id}\``, level("group"), level("subgroup"), under.filter((n) => n.fallback).length]);
  });
  return [
    "# Coverage and gaps",
    "",
    `Every source category of the brief (Part 1) and where it stands: ${counts.in} in the catalog, ${counts.written} written and`,
    `awaiting approval, ${counts.planned} planned for a later batch (the gaps). Batches and placement are in changelog.md.`,
    "A category in both source lists is counted once per list it appears in.",
    "",
    ...sections.flatMap((s) => [s, ""]),
    "## The catalog's categories",
    "",
    table(["Category", "Id", "Groups", "Subgroups", "Catch-all subgroups"], perCategory),
    "",
  ].join("\n");
}

/**
 * The catalog documents for the batches given (by default the approved ones in manifest.yaml), by
 * file name: tree.md, changelog.md, labels.md, subgroups/<category>.md, filters.md, examples.md,
 * coverage.md and a README.md index.
 */
export function renderCatalogDocs(dir: string, batches?: number[] | "all"): Record<string, string> {
  const c = new Catalog(readCatalog(dir, batches));
  const all = new Catalog(readCatalog(dir, "all"));
  const logPath = join(dir, "CHANGELOG.md");
  const changelog = existsSync(logPath) ? readFileSync(logPath, "utf8") : null;
  const categories = c.rows.nodes.filter((n) => n.level === "category");

  const docs: Record<string, string> = {
    "tree.md": renderTree(c),
    "changelog.md": changelog ?? "# Change log\n\nNo CHANGELOG.md in this catalog folder.\n",
    "labels.md": renderLabels(c),
    "filters.md": renderFilters(c),
    "examples.md": renderExamples(c),
    "coverage.md": renderCoverage(c, all, changelog),
  };
  for (const category of categories) docs[`subgroups/${category.id}.md`] = renderSubgroups(c, category);
  docs["README.md"] = [
    "# The product catalog, for review",
    "",
    `Generated by \`pnpm catalog:docs\` from packages/db/catalog (${batches === "all" ? "every batch, approved or not" : batches ? `batches ${batches.join(", ")}` : "the approved batches in manifest.yaml"}).`,
    "Don't edit these files: change the catalog files and run it again.",
    "",
    "- [tree.md](tree.md): the categorization, every level, in English, Russian and Tajik",
    "- [changelog.md](changelog.md): how the brief's source categories were placed, renamed or merged, and the batch plan",
    "- [labels.md](labels.md): the P1–P6 label catalog and its values",
    "- Subgroup specifications, one file per category:",
    ...categories.map((n) => `  - [${n.name.en}](subgroups/${n.id}.md)`),
    "- [filters.md](filters.md): the buyer filter mapping",
    "- [examples.md](examples.md): the brief's supplier examples",
    "- [coverage.md](coverage.md): every source category, its batch and status",
    "",
  ].join("\n");
  return docs;
}
