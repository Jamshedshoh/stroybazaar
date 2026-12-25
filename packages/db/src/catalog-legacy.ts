// Products from before the catalog (spec: Changes to existing tables). Every catalog import runs
// this after inserting: a product whose old flat category or free-text unit has a place in the
// catalog gets it; one whose has none waits for a later import. Products already moved are never
// touched again, so running it twice changes nothing.
import { Prisma } from "@prisma/client";
import { CATALOG_KEY, missingRequired, type Specs, type TypeLabel } from "@stroybazaar/shared";

type Tx = Prisma.TransactionClient;
type Localized = { en: string; ru: string; tj: string };

/**
 * Old category ids whose products have a real product type. Every other old id goes to the
 * fallback type of the category its catalog node sits in, with the product's name as the type
 * note, so the product lands in the admins' fallback queue.
 */
export const LEGACY_TYPE: Record<string, string> = { cement: "portland-cement", rebar: "deformed-rebar" };

/**
 * Gives pre-catalog products a product type (from `legacyCategoryId`) and a selling unit (from
 * `legacyUnit`). Returns how many products got a type and how many got a unit.
 */
export async function mapLegacyProducts(tx: Tx): Promise<{ products: number; units: number }> {
  return { products: await mapTypes(tx), units: await mapUnits(tx) };
}

const localized = (value: Prisma.JsonValue): Localized => {
  if (typeof value === "string") return { en: value, ru: value, tj: value };
  const text = (value ?? {}) as Record<string, unknown>;
  const pick = (lang: string) => (typeof text[lang] === "string" ? (text[lang] as string).trim() : "");
  return { en: pick("en"), ru: pick("ru"), tj: pick("tj") };
};

async function mapTypes(tx: Tx): Promise<number> {
  const waiting = await tx.product.findMany({
    where: { productTypeId: null, legacyCategoryId: { not: null } },
    select: { id: true, legacyCategoryId: true, name: true, specs: true },
    orderBy: { id: "asc" },
  });
  if (!waiting.length) return 0;

  const nodes = await tx.catalogNode.findMany({
    select: { id: true, level: true, ancestorIds: true, fallback: true, linkToId: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const categoryOf = (node: (typeof nodes)[number]) =>
    node.level === "category" ? node.id : (node.ancestorIds.find((id) => byId.get(id)?.level === "category") ?? null);
  const fallbackOf = new Map<string, string>();
  for (const node of nodes) {
    if (node.level !== "productType" || !node.fallback || node.linkToId) continue;
    const category = categoryOf(node);
    if (category && !fallbackOf.has(category)) fallbackOf.set(category, node.id);
  }

  const moves: { id: string; productTypeId: string; typeNote: string | null; specs: Specs }[] = [];
  for (const product of waiting) {
    const old = product.legacyCategoryId!;
    const specs = (product.specs ?? {}) as Specs;
    const explicit = LEGACY_TYPE[old];
    if (explicit && byId.get(explicit)?.level === "productType") {
      moves.push({ id: product.id, productTypeId: explicit, typeNote: null, specs });
      continue;
    }
    const node = byId.get(old);
    const category = node ? categoryOf(node) : null;
    const fallback = category ? fallbackOf.get(category) : undefined;
    if (!fallback) continue;
    const name = localized(product.name);
    moves.push({ id: product.id, productTypeId: fallback, typeNote: name.en || name.ru || name.tj || null, specs });
  }
  if (!moves.length) return 0;

  // `incomplete` as a supplier's save would set it: a required label without a value.
  const rows = await tx.productTypeLabel.findMany({
    where: { productTypeId: { in: [...new Set(moves.map((m) => m.productTypeId))] } },
    include: { label: true },
  });
  const rules = new Map<string, TypeLabel[]>();
  for (const row of rows) {
    const list = rules.get(row.productTypeId) ?? [];
    list.push({
      key: row.labelId,
      family: row.label.family,
      fieldType: row.label.fieldType,
      unit: row.label.unit,
      requirement: row.requirement,
      condition: row.conditionLabel && row.conditionValue ? { label: row.conditionLabel, value: row.conditionValue } : null,
      values: row.values,
      allowSuggestions: row.label.allowSuggestions,
      filter: row.filter,
      shownOnPage: row.shownOnPage,
      sortOrder: row.sortOrder,
    });
    rules.set(row.productTypeId, list);
  }
  for (const move of moves) {
    const incomplete = missingRequired(rules.get(move.productTypeId) ?? [], move.specs).length > 0;
    await tx.product.update({
      where: { id: move.id },
      data: { productTypeId: move.productTypeId, typeNote: move.typeNote, incomplete },
    });
  }
  return moves.length;
}

const spelling = (text: string) => text.trim().toLowerCase();

/** A free unit id from the unit's English (or other) text, e.g. "bucket-20-l". */
async function unitIdFor(tx: Tx, text: Localized): Promise<string> {
  const slug =
    (text.en || text.ru || text.tj)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "unit";
  const base = CATALOG_KEY.test(slug) ? slug : "unit";
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!(await tx.sellUnit.findUnique({ where: { id }, select: { id: true } }))) return id;
  }
}

async function mapUnits(tx: Tx): Promise<number> {
  const waiting = await tx.product.findMany({
    where: { unitId: null, legacyUnit: { not: Prisma.AnyNull } },
    select: { id: true, legacyUnit: true },
    orderBy: { id: "asc" },
  });
  if (!waiting.length) return 0;

  const byAlias = new Map<string, string>();
  for (const unit of await tx.sellUnit.findMany({ select: { id: true, aliases: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] })) {
    for (const alias of unit.aliases) if (!byAlias.has(spelling(alias))) byAlias.set(spelling(alias), unit.id);
  }

  let mapped = 0;
  for (const product of waiting) {
    const text = localized(product.legacyUnit);
    let unitId = [text.en, text.ru].map(spelling).filter(Boolean).map((s) => byAlias.get(s)).find((id) => id !== undefined);
    if (!unitId) {
      if (!text.en && !text.ru && !text.tj) continue;
      // No unit has this spelling: a new one from the product's text, for an admin to check.
      const any = text.en || text.ru || text.tj;
      const name = { en: text.en || any, ru: text.ru || any, tj: text.tj || any };
      const aliases = [...new Set([name.en, name.ru, name.tj].map(spelling))];
      unitId = await unitIdFor(tx, text);
      await tx.sellUnit.create({ data: { id: unitId, name, aliases, needsReview: ["en", "ru", "tj"], sortOrder: 1000 } });
      for (const alias of aliases) byAlias.set(alias, unitId);
    }
    await tx.product.update({ where: { id: product.id }, data: { unitId } });
    mapped++;
  }
  return mapped;
}
