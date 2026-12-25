// Reads and checks the catalog files (packages/db/catalog). The format, one category per file:
//
//   batch: 1                      # only batches listed as approved in manifest.yaml are imported
//   department: home-improvement
//   review: [tj]                  # languages needing review; every entry inherits it unless it sets its own
//   category: { key, n: [en, ru, tj], icon? }
//   labels: [ { label, req?, filter?, page?, values?, when? } ]    # inherited by every type below
//   groups:
//     - key, n, icon?, pass?, labels?, subgroups: [ { key, n, pass?, labels?, types: [ { key, n, fallback?, labels? } ] } ]
//     - { shortcut: <node key>, key, n }                           # allowed among groups, subgroups and types
//   batch: N on any group, subgroup, type or shortcut              # it joins its category in that later batch:
//                                                                  # left out, with everything under it, until approved
//
// A shortcut points at the same batch or an earlier one; if its target's batch is not approved, the
// read fails rather than leave a dead link.
// plus units.yaml, labels.yaml (the label library) and departments.yaml. Everything is checked
// before anything is written; problems are reported together.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const KEY = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LANGUAGES = ["en", "ru", "tj"] as const;
type Localized = { en: string; ru: string; tj: string };

const Key = z.string().regex(KEY, "must be a key like portland-cement (lower-case letters, digits, dashes)");
const Text = z.string().trim().min(1, "empty language");
const Name = z.tuple([Text, Text, Text]);
const Review = z.array(z.enum(LANGUAGES));

const LabelRef = z
  .object({
    label: Key,
    req: z.enum(["required", "conditional", "recommended", "optional"]).default("optional"),
    filter: z.boolean().default(false),
    page: z.boolean().default(true),
    values: z.array(Key).optional(),
    when: z.object({ label: Key, value: Key }).strict().optional(),
  })
  .strict()
  .refine((ref) => (ref.req === "conditional") === Boolean(ref.when), "a conditional label needs `when`, and only it");
type LabelRef = z.infer<typeof LabelRef>;

const Batch = z.number().int().min(1);
const Shortcut = z.object({ shortcut: Key, key: Key, n: Name, review: Review.optional(), batch: Batch.optional() }).strict();
const Common = {
  key: Key,
  n: Name,
  icon: z.string().min(1).optional(),
  review: Review.optional(),
  labels: z.array(LabelRef).optional(),
  batch: Batch.optional(),
};
const TypeEntry = z.object({ ...Common, fallback: z.boolean().optional() }).strict();
const SubgroupEntry = z.object({ ...Common, pass: z.boolean().optional(), types: z.array(z.record(z.string(), z.unknown())) }).strict();
const GroupEntry = z.object({ ...Common, pass: z.boolean().optional(), subgroups: z.array(z.record(z.string(), z.unknown())) }).strict();

const CategoryFile = z
  .object({
    batch: Batch,
    department: Key,
    review: Review.optional(),
    category: z.object({ key: Key, n: Name, icon: z.string().min(1).optional(), review: Review.optional() }).strict(),
    labels: z.array(LabelRef).optional(),
    groups: z.array(z.record(z.string(), z.unknown())),
  })
  .strict();

const LabelsFile = z
  .object({
    review: Review.optional(),
    labels: z.array(
      z
        .object({
          key: Key,
          family: z.enum(["P1", "P2", "P3", "P4", "P5", "P6"]),
          type: z.enum(["single", "multi", "number", "boolean", "text"]),
          unit: z.string().min(1).nullable().optional(),
          suggestions: z.boolean().optional(),
          n: Name,
          description: Name.optional(),
          review: Review.optional(),
          values: z.array(z.object({ key: Key, n: Name, review: Review.optional() }).strict()).optional(),
        })
        .strict(),
    ),
  })
  .strict();

const UnitsFile = z
  .object({
    review: Review.optional(),
    units: z.array(z.object({ key: Key, n: Name, aliases: z.array(z.string().min(1)).default([]), review: Review.optional() }).strict()),
  })
  .strict();

const DepartmentsFile = z
  .object({
    review: Review.optional(),
    departments: z.array(z.object({ key: Key, n: Name, icon: z.string().min(1).optional(), review: Review.optional() }).strict()),
  })
  .strict();

const Manifest = z.object({ approved: z.array(z.number().int().min(1)) }).strict();

export type CatalogLevelName = "department" | "category" | "group" | "subgroup" | "productType";
export type NodeRow = {
  id: string;
  level: CatalogLevelName;
  parentId: string | null;
  name: Localized;
  icon: string | null;
  sortOrder: number;
  passThrough: boolean;
  fallback: boolean;
  linkToId: string | null;
  needsReview: string[];
  /** The content batch the node comes in: its file's, or its own when it joined the category later. */
  batch: number;
};
export type LabelRow = {
  id: string;
  name: Localized;
  description: Localized | null;
  family: "P1" | "P2" | "P3" | "P4" | "P5" | "P6";
  fieldType: "single" | "multi" | "number" | "boolean" | "text";
  unit: string | null;
  allowSuggestions: boolean;
  needsReview: string[];
};
export type ValueRow = { labelId: string; key: string; name: Localized; sortOrder: number; needsReview: string[] };
export type UnitRow = { id: string; name: Localized; aliases: string[]; sortOrder: number; needsReview: string[] };
export type TypeLabelRow = {
  productTypeId: string;
  labelId: string;
  requirement: "required" | "conditional" | "recommended" | "optional";
  conditionLabel: string | null;
  conditionValue: string | null;
  values: string[];
  filter: boolean;
  shownOnPage: boolean;
  sortOrder: number;
};
/** Nodes are ordered parents first. */
export type CatalogRows = { nodes: NodeRow[]; labels: LabelRow[]; values: ValueRow[]; units: UnitRow[]; typeLabels: TypeLabelRow[] };

export class CatalogFileError extends Error {
  constructor(readonly problems: string[]) {
    super(`The catalog files have ${problems.length} problem(s):\n${problems.join("\n")}`);
    this.name = "CatalogFileError";
  }
}

const localized = ([en, ru, tj]: [string, string, string]): Localized => ({ en, ru, tj });

/**
 * Reads the catalog in `dir`: the batches approved in its manifest, the ones given, or "all". Every
 * file is checked, approved or not; only the approved entries are returned.
 */
export function readCatalog(dir: string, batches?: number[] | "all"): CatalogRows {
  const problems: string[] = [];

  function check<T extends z.ZodType>(schema: T, value: unknown, where: string): z.infer<T> | null {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    for (const issue of result.error.issues) {
      problems.push(`${where}${issue.path.length ? `.${issue.path.join(".")}` : ""}: ${issue.message}`);
    }
    return null;
  }
  function readYaml(file: string): unknown {
    try {
      return parse(readFileSync(join(dir, file), "utf8"));
    } catch (error) {
      problems.push(`${file}: ${(error as Error).message}`);
      return null;
    }
  }
  const fail = () => {
    throw new CatalogFileError(problems);
  };

  // A catalog without content yet (no file) is empty, not broken.
  const optional = <T extends z.ZodType>(schema: T, file: string, empty: z.infer<T>): z.infer<T> | null =>
    existsSync(join(dir, file)) ? check(schema, readYaml(file), file) : empty;
  const manifest = optional(Manifest, "manifest.yaml", { approved: [] });
  const units = optional(UnitsFile, "units.yaml", { units: [] });
  const labelsFile = optional(LabelsFile, "labels.yaml", { labels: [] });
  const departments = optional(DepartmentsFile, "departments.yaml", { departments: [] });
  const special = new Set(["manifest.yaml", "units.yaml", "labels.yaml", "departments.yaml"]);
  const categoryFiles = readdirSync(dir)
    .filter((file) => file.endsWith(".yaml") && !special.has(file))
    .sort()
    .map((file) => ({ file, data: check(CategoryFile, readYaml(file), file) }));
  if (problems.length || !manifest || !units || !labelsFile || !departments) fail();
  const approved = batches === "all" ? null : new Set(batches ?? manifest!.approved);

  const rows: CatalogRows = { nodes: [], labels: [], values: [], units: [], typeLabels: [] };

  // Units and labels.
  const seenUnits = new Set<string>();
  units!.units.forEach((unit, i) => {
    if (seenUnits.has(unit.key)) problems.push(`units.yaml: duplicate unit "${unit.key}"`);
    seenUnits.add(unit.key);
    rows.units.push({
      id: unit.key,
      name: localized(unit.n),
      aliases: unit.aliases.map((a) => a.trim().toLowerCase()),
      sortOrder: i,
      needsReview: unit.review ?? units!.review ?? [],
    });
  });
  const labelValues = new Map<string, Set<string>>();
  const labelTypes = new Map<string, LabelRow["fieldType"]>();
  for (const label of labelsFile!.labels) {
    if (labelTypes.has(label.key)) problems.push(`labels.yaml: duplicate label "${label.key}"`);
    const isChoice = label.type === "single" || label.type === "multi";
    if (label.type === "number" && !label.unit) problems.push(`labels.yaml: number label "${label.key}" needs a unit`);
    if (label.type !== "number" && label.unit) problems.push(`labels.yaml: only number labels have a unit ("${label.key}")`);
    if (isChoice && !label.values?.length) problems.push(`labels.yaml: choice label "${label.key}" needs values`);
    if (!isChoice && label.values?.length) problems.push(`labels.yaml: only choice labels have values ("${label.key}")`);
    labelTypes.set(label.key, label.type);
    const review = label.review ?? labelsFile!.review ?? [];
    rows.labels.push({
      id: label.key,
      name: localized(label.n),
      description: label.description ? localized(label.description) : null,
      family: label.family,
      fieldType: label.type,
      unit: label.unit ?? null,
      allowSuggestions: label.suggestions ?? false,
      needsReview: review,
    });
    const keys = new Set<string>();
    (label.values ?? []).forEach((value, i) => {
      if (keys.has(value.key)) problems.push(`labels.yaml: duplicate value "${value.key}" in "${label.key}"`);
      keys.add(value.key);
      rows.values.push({ labelId: label.key, key: value.key, name: localized(value.n), sortOrder: i, needsReview: value.review ?? review });
    });
    labelValues.set(label.key, keys);
  }

  // The tree.
  const nodeIds = new Set<string>();
  const shortcuts: { node: NodeRow; target: string; where: string }[] = [];
  function addNode(node: NodeRow, where: string) {
    if (nodeIds.has(node.id)) problems.push(`${where}: duplicate key "${node.id}"`);
    nodeIds.add(node.id);
    rows.nodes.push(node);
  }
  departments!.departments.forEach((d, i) =>
    addNode(
      {
        id: d.key,
        level: "department",
        parentId: null,
        name: localized(d.n),
        icon: d.icon ?? null,
        sortOrder: i,
        passThrough: false,
        fallback: false,
        linkToId: null,
        needsReview: d.review ?? departments!.review ?? [],
        batch: 1,
      },
      "departments.yaml",
    ),
  );
  const departmentIds = new Set(departments!.departments.map((d) => d.key));

  /** A type's labels: inherited entries first, a later entry for the same label replacing an earlier one in place. */
  function mergeLabels(chain: (LabelRef[] | undefined)[]): Map<string, LabelRef> {
    const merged = new Map<string, LabelRef>();
    for (const list of chain) for (const ref of list ?? []) merged.set(ref.label, ref);
    return merged;
  }

  function addTypeLabels(typeId: string, merged: Map<string, LabelRef>, where: string) {
    let order = 0;
    for (const ref of merged.values()) {
      const known = labelValues.get(ref.label);
      if (!labelTypes.has(ref.label)) {
        problems.push(`${where}: unknown label "${ref.label}"`);
        continue;
      }
      for (const value of ref.values ?? []) {
        if (!known?.has(value)) problems.push(`${where}: unknown value "${value}" for label "${ref.label}"`);
      }
      if (ref.when) {
        const conditionType = labelTypes.get(ref.when.label);
        if (!merged.has(ref.when.label)) problems.push(`${where}: condition on "${ref.when.label}", which "${typeId}" does not use`);
        else if (conditionType !== "single" && conditionType !== "multi") problems.push(`${where}: condition label "${ref.when.label}" is not a choice`);
        else if (!labelValues.get(ref.when.label)?.has(ref.when.value)) {
          problems.push(`${where}: condition value "${ref.when.value}" is not a value of "${ref.when.label}"`);
        }
      }
      rows.typeLabels.push({
        productTypeId: typeId,
        labelId: ref.label,
        requirement: ref.req,
        conditionLabel: ref.when?.label ?? null,
        conditionValue: ref.when?.value ?? null,
        values: ref.values ?? [],
        filter: ref.filter,
        shownOnPage: ref.page,
        sortOrder: order++,
      });
    }
  }

  type Level = "group" | "subgroup" | "productType";
  const childLevel: Record<"category" | "group" | "subgroup", Level> = { category: "group", group: "subgroup", subgroup: "productType" };
  const childList: Record<Level, string | null> = { group: "subgroups", subgroup: "types", productType: null };

  function walk(
    entries: Record<string, unknown>[],
    level: Level,
    parentId: string,
    inherited: { review: string[]; labels: (LabelRef[] | undefined)[]; batch: number },
    where: string,
  ) {
    /** The entry's own batch, which may be later than its parent's and never earlier. */
    const batchOf = (key: string, own: number | undefined, at: string) => {
      if (own !== undefined && own < inherited.batch) problems.push(`${at}: "${key}" is in batch ${own}, earlier than its parent's batch ${inherited.batch}`);
      return own ?? inherited.batch;
    };
    entries.forEach((raw, i) => {
      const at = `${where}[${i}]`;
      if ("shortcut" in raw) {
        const entry = check(Shortcut, raw, at);
        if (!entry) return;
        const node: NodeRow = {
          id: entry.key,
          level,
          parentId,
          name: localized(entry.n),
          icon: null,
          sortOrder: i,
          passThrough: false,
          fallback: false,
          linkToId: entry.shortcut,
          needsReview: entry.review ?? inherited.review,
          batch: batchOf(entry.key, entry.batch, at),
        };
        addNode(node, at);
        shortcuts.push({ node, target: entry.shortcut, where: at });
        return;
      }
      const schema = level === "group" ? GroupEntry : level === "subgroup" ? SubgroupEntry : TypeEntry;
      const entry = check(schema, raw, at) as z.infer<typeof GroupEntry> & z.infer<typeof SubgroupEntry> & z.infer<typeof TypeEntry>;
      if (!entry) return;
      const review = entry.review ?? inherited.review;
      const batch = batchOf(entry.key, entry.batch, at);
      addNode(
        {
          id: entry.key,
          level,
          parentId,
          name: localized(entry.n),
          icon: entry.icon ?? null,
          sortOrder: i,
          passThrough: entry.pass ?? false,
          fallback: entry.fallback ?? false,
          linkToId: null,
          needsReview: review,
          batch,
        },
        at,
      );
      const labels = [...inherited.labels, entry.labels];
      if (level === "productType") {
        addTypeLabels(entry.key, mergeLabels(labels), at);
      } else {
        const list = childList[level]!;
        walk((entry as Record<string, unknown>)[list] as Record<string, unknown>[], childLevel[level], entry.key, { review: inherited.review, labels, batch }, `${at}.${list}`);
      }
    });
  }

  // Every file is walked, so a category keeps its place among all the files whichever batches are approved.
  for (const { file, data } of categoryFiles) {
    if (!data) continue;
    if (!departmentIds.has(data.department)) problems.push(`${file}: unknown department "${data.department}"`);
    const review = data.review ?? [];
    addNode(
      {
        id: data.category.key,
        level: "category",
        parentId: data.department,
        name: localized(data.category.n),
        icon: data.category.icon ?? null,
        sortOrder: rows.nodes.filter((n) => n.level === "category" && n.parentId === data.department).length,
        passThrough: false,
        fallback: false,
        linkToId: null,
        needsReview: data.category.review ?? review,
        batch: data.batch,
      },
      file,
    );
    walk(data.groups, "group", data.category.key, { review, labels: [data.labels], batch: data.batch }, `${file}: groups`);
  }

  // Only approved entries are returned: an entry is kept when its batch is approved and its parent is kept.
  const kept = new Set<string>();
  for (const node of rows.nodes) {
    if (node.level === "department" || ((!approved || approved.has(node.batch)) && node.parentId !== null && kept.has(node.parentId))) kept.add(node.id);
  }

  // A shortcut points at a real node, never at another shortcut, in its own batch or an earlier one.
  const byId = new Map(rows.nodes.map((n) => [n.id, n]));
  for (const { node, target, where } of shortcuts) {
    const to = byId.get(target);
    if (!to) problems.push(`${where}: shortcut "${node.id}" points at unknown node "${target}"`);
    else if (to.linkToId) problems.push(`${where}: shortcut "${node.id}" points at another shortcut "${target}"`);
    else if (to.level === "department") problems.push(`${where}: shortcut "${node.id}" points at a department`);
    else if (to.batch > node.batch) problems.push(`${where}: shortcut "${node.id}" (batch ${node.batch}) points at "${target}" in batch ${to.batch}, a later batch`);
    else if (kept.has(node.id) && !kept.has(target)) {
      problems.push(`${where}: shortcut "${node.id}" points at "${target}" in batch ${to.batch}, which is not approved`);
    }
  }

  if (problems.length) fail();
  rows.nodes = rows.nodes.filter((n) => kept.has(n.id));
  rows.typeLabels = rows.typeLabels.filter((t) => kept.has(t.productTypeId));
  // Parents first, whatever order the files came in.
  const depth: Record<CatalogLevelName, number> = { department: 0, category: 1, group: 2, subgroup: 3, productType: 4 };
  rows.nodes.sort((a, b) => depth[a.level] - depth[b.level]);
  return rows;
}
