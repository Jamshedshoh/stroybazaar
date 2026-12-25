// The rules for a supplier's product writes (spec: Publishing rules). Both supplier-api and the
// older api product routes go through these, so they can't drift apart.
import { randomUUID } from "node:crypto";
import { prisma, type Prisma, type PrismaClient } from "@stroybazaar/db";
import { checkSpecs, missingRequired, type SpecProblem, type Specs, type SubgroupField } from "@stroybazaar/shared";
import { unprocessable } from "../errors";
import { specsOf } from "./products";
import { subgroupLabels, type SubgroupFieldRow } from "./subgroups";

type Tx = Prisma.TransactionClient | PrismaClient;
export type Suggestion = { label: string; text: string };

export type CatalogInput = {
  subgroupId: string;
  unitId: string;
  specs: Record<string, unknown>;
  suggestions?: Suggestion[];
  classNote?: string | null;
};

export type CatalogFields = {
  subgroupId: string;
  unitId: string;
  specs: Specs;
  incomplete: boolean;
  classNote: string | null;
  missing: string[];
};

const sameText = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
const names = (name: Prisma.JsonValue) => Object.values((name ?? {}) as Record<string, string>);

/**
 * A supplier's suggestion as a value key: one of the label's values the subgroup offers when its name
 * matches in any language, else a pending value of this supplier with that text (reused when they
 * suggested it before, otherwise created as `s-<random>`, the same text in all three languages).
 */
async function suggestionKey(row: SubgroupFieldRow, text: string, supplierId: string, tx: Tx): Promise<string> {
  const known = row.values.find((v) => names(v.name).some((n) => sameText(n, text)));
  if (known) return known.key;
  const t = text.trim();
  const value = await tx.labelValue.create({
    data: {
      labelId: row.label.id,
      key: `s-${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      name: { en: t, ru: t, tj: t },
      status: "pending",
      suggestedBySupplierId: supplierId,
      sortOrder: 1000,
    },
  });
  // Offered from now on in this write too, so a repeated suggestion reuses it.
  row.values.push(value);
  row.field.values.push(value.key);
  return value.key;
}

/** Choice values a product already holds for a label, whatever their status now. */
const heldValues = (held: Specs | undefined, label: string): string[] => {
  const value = held?.[label];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : typeof value === "string" ? [value] : [];
};

/**
 * Checks a product's subgroup, unit and specs, turning suggestions into pending values (written in
 * `tx`, so a refused write leaves none behind). `held` is what the product already stores in this
 * subgroup: those values stay allowed even after an admin retires them or takes them off the
 * subgroup, so a product is never blocked by a value it already had (spec: products keep retired
 * values). Throws 422 UNKNOWN_SUBGROUP, UNKNOWN_UNIT, CLASS_NOTE_REQUIRED (the catch-all subgroup)
 * or INVALID_SPECS with `details.problems`.
 */
export async function prepareCatalogFields(input: CatalogInput, supplierId: string, tx: Tx, held?: Specs): Promise<CatalogFields> {
  const subgroup = await tx.catalogNode.findUnique({ where: { id: input.subgroupId } });
  if (!subgroup || subgroup.level !== "subgroup" || subgroup.linkToId) {
    throw unprocessable("UNKNOWN_SUBGROUP", `Subgroup "${input.subgroupId}" does not exist.`);
  }
  const unit = await tx.sellUnit.findUnique({ where: { id: input.unitId } });
  if (!unit) throw unprocessable("UNKNOWN_UNIT", `Unit "${input.unitId}" does not exist.`);
  const note = input.classNote?.trim() || null;
  if (subgroup.fallback && !note) throw unprocessable("CLASS_NOTE_REQUIRED", "Say what the product is: it goes to the catalog team.");

  const rows = await subgroupLabels(subgroup.id, { supplierId });
  const byKey = new Map(rows.map((r) => [r.label.id, r]));
  const specs: Record<string, unknown> = { ...input.specs };
  const problems: SpecProblem[] = [];
  for (const suggestion of input.suggestions ?? []) {
    const text = suggestion.text.trim();
    if (!text) continue;
    const row = byKey.get(suggestion.label);
    if (!row) problems.push({ label: suggestion.label, code: "UNKNOWN_LABEL" });
    else if (!row.label.allowSuggestions || (row.label.fieldType !== "single" && row.label.fieldType !== "multi")) {
      problems.push({ label: suggestion.label, code: "WRONG_TYPE" });
    } else if (text.length > 100) problems.push({ label: suggestion.label, code: "TOO_LONG" });
    else {
      const key = await suggestionKey(row, text, supplierId, tx);
      const current = specs[row.label.id];
      specs[row.label.id] =
        row.label.fieldType === "single" ? key : [...new Set([...(Array.isArray(current) ? current : current ? [current] : []), key])];
    }
  }
  const labels = rows.map((r) => r.field);
  const allowed = labels.map((l) => {
    const extra = heldValues(held, l.key).filter((v) => !l.values.includes(v));
    return extra.length ? { ...l, values: [...l.values, ...extra] } : l;
  });
  const checked = checkSpecs(allowed, specs);
  problems.push(...checked.problems);
  if (problems.length) throw unprocessable("INVALID_SPECS", "Some specs are not right.", { problems });

  const missing = missingRequired(labels, checked.specs);
  return {
    subgroupId: subgroup.id,
    unitId: unit.id,
    specs: checked.specs,
    incomplete: missing.length > 0,
    classNote: subgroup.fallback ? note : null,
    missing,
  };
}

/** The catalog part of a product write body; every field optional. */
export type CatalogBody = {
  subgroupId?: string | null;
  unitId?: string | null;
  specs?: Record<string, unknown>;
  suggestions?: Suggestion[];
  classNote?: string | null;
};

type Stored = { subgroupId: string | null; unitId: string | null; specs: Prisma.JsonValue; classNote: string | null };

function requireSubgroupAndUnit(subgroupId: string | null | undefined, unitId: string | null | undefined) {
  if (!subgroupId) throw unprocessable("SUBGROUP_REQUIRED", "Choose where the product belongs (its subgroup).");
  if (!unitId) throw unprocessable("UNIT_REQUIRED", "Choose the unit it is sold in.");
  return { subgroupId, unitId };
}

/**
 * The specs a product keeps when it moves to another subgroup: the labels the new subgroup also
 * uses, and of a choice label only the values it offers there (`offered`: the subgroup's fields,
 * with the supplier's own pending values when a supplier moves it). The rest is dropped.
 */
export function specsForMove(specs: Specs, offered: SubgroupField[]): Specs {
  const fields = new Map(offered.map((f) => [f.key, f]));
  const kept: Specs = {};
  for (const [key, value] of Object.entries(specs)) {
    const field = fields.get(key);
    if (!field) continue;
    if (field.fieldType !== "single" && field.fieldType !== "multi") {
      kept[key] = value;
      continue;
    }
    const allowed = new Set(field.values);
    if (Array.isArray(value)) {
      const list = value.filter((v) => typeof v === "string" && allowed.has(v));
      if (list.length) kept[key] = list;
    } else if (typeof value === "string" && allowed.has(value)) kept[key] = value;
  }
  return kept;
}

/** Catalog fields for a new product: subgroup and unit are required. */
export async function catalogFieldsForCreate(body: CatalogBody, supplierId: string, tx: Tx): Promise<CatalogFields> {
  return prepareCatalogFields(
    { ...requireSubgroupAndUnit(body.subgroupId, body.unitId), specs: body.specs ?? {}, suggestions: body.suggestions, classNote: body.classNote },
    supplierId,
    tx,
  );
}

/**
 * Catalog fields for a PATCH, merged with what is stored; null when the body sends none of them,
 * so a price or stock edit of an old product runs no catalog checks. Sent specs replace the stored
 * ones; a new subgroup without specs keeps the stored values the new subgroup also uses (`specsForMove`).
 */
export async function catalogFieldsForUpdate(body: CatalogBody, stored: Stored, supplierId: string, tx: Tx): Promise<CatalogFields | null> {
  const touched = (["subgroupId", "unitId", "specs", "suggestions", "classNote"] as const).some((k) => body[k] !== undefined);
  if (!touched) return null;
  const ids = requireSubgroupAndUnit(body.subgroupId ?? stored.subgroupId, body.unitId ?? stored.unitId);
  let specs: Record<string, unknown> = body.specs ?? specsOf(stored.specs);
  if (!body.specs && ids.subgroupId !== stored.subgroupId) {
    specs = specsForMove(specsOf(stored.specs), (await subgroupLabels(ids.subgroupId, { supplierId })).map((r) => r.field));
  }
  return prepareCatalogFields(
    { ...ids, specs, suggestions: body.suggestions, classNote: body.classNote !== undefined ? body.classNote : stored.classNote },
    supplierId,
    tx,
    ids.subgroupId === stored.subgroupId ? specsOf(stored.specs) : undefined,
  );
}

/** The labels a stored product still needs before it can be listed (none for a product without a subgroup). */
export async function missingFor(product: Stored): Promise<string[]> {
  if (!product.subgroupId) return [];
  return missingRequired((await subgroupLabels(product.subgroupId)).map((r) => r.field), specsOf(product.specs));
}

/**
 * Whether a product is listed after a write. Switching an unlisted product on needs it complete
 * (422 INCOMPLETE with `details.missing`); nothing here ever switches a listed product off.
 */
export function nextActive(requested: boolean | undefined, current: boolean, missing: string[]): boolean {
  if (requested === true && !current && missing.length) {
    throw unprocessable("INCOMPLETE", "Fill in the required specs before listing it.", { missing });
  }
  return requested ?? current;
}

/**
 * Re-checks whether products are complete, after the rules or their specs changed outside a
 * supplier's save. Returns how many became incomplete. It never changes whether one is listed.
 */
export async function recomputeIncomplete(where: Prisma.ProductWhereInput): Promise<number> {
  const products = await prisma.product.findMany({
    where: { AND: [where, { subgroupId: { not: null } }] },
    select: { id: true, subgroupId: true, specs: true, incomplete: true },
  });
  const rules = new Map<string, SubgroupField[]>();
  const nowIncomplete: string[] = [];
  const nowComplete: string[] = [];
  for (const product of products) {
    const subgroupId = product.subgroupId!;
    if (!rules.has(subgroupId)) rules.set(subgroupId, (await subgroupLabels(subgroupId)).map((r) => r.field));
    const incomplete = missingRequired(rules.get(subgroupId)!, specsOf(product.specs)).length > 0;
    if (incomplete !== product.incomplete) (incomplete ? nowIncomplete : nowComplete).push(product.id);
  }
  if (nowIncomplete.length) await prisma.product.updateMany({ where: { id: { in: nowIncomplete } }, data: { incomplete: true } });
  if (nowComplete.length) await prisma.product.updateMany({ where: { id: { in: nowComplete } }, data: { incomplete: false } });
  return nowIncomplete.length;
}
