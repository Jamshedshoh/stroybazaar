// The rules for a supplier's product writes (spec: Publishing rules). Both supplier-api and the
// older api product routes go through these, so they can't drift apart.
import { randomUUID } from "node:crypto";
import { prisma, type Prisma, type PrismaClient } from "@stroybazaar/db";
import { checkSpecs, missingRequired, type SpecProblem, type Specs, type TypeLabel } from "@stroybazaar/shared";
import { unprocessable } from "../errors";
import { specsOf } from "./products";
import { typeLabels, type TypeLabelRow } from "./types";

type Tx = Prisma.TransactionClient | PrismaClient;
export type Suggestion = { label: string; text: string };

export type CatalogInput = {
  productTypeId: string;
  unitId: string;
  specs: Record<string, unknown>;
  suggestions?: Suggestion[];
  typeNote?: string | null;
};

export type CatalogFields = {
  productTypeId: string;
  unitId: string;
  specs: Specs;
  incomplete: boolean;
  typeNote: string | null;
  missing: string[];
};

const sameText = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
const names = (name: Prisma.JsonValue) => Object.values((name ?? {}) as Record<string, string>);

/**
 * A supplier's suggestion as a value key: one of the label's values the type offers when its name
 * matches in any language, else a pending value of this supplier with that text (reused when they
 * suggested it before, otherwise created as `s-<random>`, the same text in all three languages).
 */
async function suggestionKey(row: TypeLabelRow, text: string, supplierId: string, tx: Tx): Promise<string> {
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
  row.typeLabel.values.push(value.key);
  return value.key;
}

/** Choice values a product already holds for a label, whatever their status now. */
const heldValues = (held: Specs | undefined, label: string): string[] => {
  const value = held?.[label];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : typeof value === "string" ? [value] : [];
};

/**
 * Checks a product's type, unit and specs, turning suggestions into pending values (written in
 * `tx`, so a refused write leaves none behind). `held` is what the product already stores for
 * this type: those values stay allowed even after an admin retires them or takes them off the
 * type, so a product is never blocked by a value it already had (spec: products keep retired
 * values). Throws 422 UNKNOWN_PRODUCT_TYPE, UNKNOWN_UNIT, TYPE_NOTE_REQUIRED (fallback types) or
 * INVALID_SPECS with `details.problems`.
 */
export async function prepareCatalogFields(input: CatalogInput, supplierId: string, tx: Tx, held?: Specs): Promise<CatalogFields> {
  const type = await tx.catalogNode.findUnique({ where: { id: input.productTypeId } });
  if (!type || type.level !== "productType" || type.linkToId) {
    throw unprocessable("UNKNOWN_PRODUCT_TYPE", `Product type "${input.productTypeId}" does not exist.`);
  }
  const unit = await tx.sellUnit.findUnique({ where: { id: input.unitId } });
  if (!unit) throw unprocessable("UNKNOWN_UNIT", `Unit "${input.unitId}" does not exist.`);
  const note = input.typeNote?.trim() || null;
  if (type.fallback && !note) throw unprocessable("TYPE_NOTE_REQUIRED", "Say what the product is: it goes to the catalog team.");

  const rows = await typeLabels(type.id, { supplierId });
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
  const labels = rows.map((r) => r.typeLabel);
  const allowed = labels.map((l) => {
    const extra = heldValues(held, l.key).filter((v) => !l.values.includes(v));
    return extra.length ? { ...l, values: [...l.values, ...extra] } : l;
  });
  const checked = checkSpecs(allowed, specs);
  problems.push(...checked.problems);
  if (problems.length) throw unprocessable("INVALID_SPECS", "Some specs are not right.", { problems });

  const missing = missingRequired(labels, checked.specs);
  return {
    productTypeId: type.id,
    unitId: unit.id,
    specs: checked.specs,
    incomplete: missing.length > 0,
    typeNote: type.fallback ? note : null,
    missing,
  };
}

/** The catalog part of a product write body; every field optional. */
export type CatalogBody = {
  productTypeId?: string | null;
  unitId?: string | null;
  specs?: Record<string, unknown>;
  suggestions?: Suggestion[];
  typeNote?: string | null;
};

type Stored = { productTypeId: string | null; unitId: string | null; specs: Prisma.JsonValue; typeNote: string | null };

function requireTypeAndUnit(productTypeId: string | null | undefined, unitId: string | null | undefined) {
  if (!productTypeId) throw unprocessable("PRODUCT_TYPE_REQUIRED", "Choose what the product is (its product type).");
  if (!unitId) throw unprocessable("UNIT_REQUIRED", "Choose the unit it is sold in.");
  return { productTypeId, unitId };
}

/** Catalog fields for a new product: type and unit are required. */
export async function catalogFieldsForCreate(body: CatalogBody, supplierId: string, tx: Tx): Promise<CatalogFields> {
  return prepareCatalogFields(
    { ...requireTypeAndUnit(body.productTypeId, body.unitId), specs: body.specs ?? {}, suggestions: body.suggestions, typeNote: body.typeNote },
    supplierId,
    tx,
  );
}

/**
 * Catalog fields for a PATCH, merged with what is stored; null when the body sends none of them,
 * so a price or stock edit of an old product runs no catalog checks. Sent specs replace the stored
 * ones; a new type without specs keeps the stored values of the labels the new type uses.
 */
export async function catalogFieldsForUpdate(body: CatalogBody, stored: Stored, supplierId: string, tx: Tx): Promise<CatalogFields | null> {
  const touched = (["productTypeId", "unitId", "specs", "suggestions", "typeNote"] as const).some((k) => body[k] !== undefined);
  if (!touched) return null;
  const ids = requireTypeAndUnit(body.productTypeId ?? stored.productTypeId, body.unitId ?? stored.unitId);
  let specs: Record<string, unknown> = body.specs ?? specsOf(stored.specs);
  if (!body.specs && ids.productTypeId !== stored.productTypeId) {
    const keep = new Set((await typeLabels(ids.productTypeId)).map((r) => r.label.id));
    specs = Object.fromEntries(Object.entries(specs).filter(([key]) => keep.has(key)));
  }
  return prepareCatalogFields(
    { ...ids, specs, suggestions: body.suggestions, typeNote: body.typeNote !== undefined ? body.typeNote : stored.typeNote },
    supplierId,
    tx,
    ids.productTypeId === stored.productTypeId ? specsOf(stored.specs) : undefined,
  );
}

/** The labels a stored product still needs before it can be listed (none for a product without a type). */
export async function missingFor(product: Stored): Promise<string[]> {
  if (!product.productTypeId) return [];
  return missingRequired((await typeLabels(product.productTypeId)).map((r) => r.typeLabel), specsOf(product.specs));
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
    where: { AND: [where, { productTypeId: { not: null } }] },
    select: { id: true, productTypeId: true, specs: true, incomplete: true },
  });
  const rules = new Map<string, TypeLabel[]>();
  const nowIncomplete: string[] = [];
  const nowComplete: string[] = [];
  for (const product of products) {
    const typeId = product.productTypeId!;
    if (!rules.has(typeId)) rules.set(typeId, (await typeLabels(typeId)).map((r) => r.typeLabel));
    const incomplete = missingRequired(rules.get(typeId)!, specsOf(product.specs)).length > 0;
    if (incomplete !== product.incomplete) (incomplete ? nowIncomplete : nowComplete).push(product.id);
  }
  if (nowIncomplete.length) await prisma.product.updateMany({ where: { id: { in: nowIncomplete } }, data: { incomplete: true } });
  if (nowComplete.length) await prisma.product.updateMany({ where: { id: { in: nowComplete } }, data: { incomplete: false } });
  return nowIncomplete.length;
}
