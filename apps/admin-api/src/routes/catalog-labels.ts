import { prisma, Prisma, type Label, type LabelValue, type SubgroupLabel } from "@stroybazaar/db";
import {
  conflict,
  loadTree,
  missingFor,
  notFound,
  pathOf,
  recomputeIncomplete,
  specsForMove,
  specsOf,
  subgroupLabels,
  unprocessable,
  z,
  type ApiRouter,
} from "@stroybazaar/server";
import { LABEL_UNITS, missingRequired } from "@stroybazaar/shared";
import * as C from "../catalog-schemas";

type Tx = Prisma.TransactionClient;
type Localized = z.input<typeof C.AdminLabel>["name"];
type Language = "en" | "ru" | "tj";
const text = (value: Prisma.JsonValue) => value as Localized;
const without = (list: string[], remove: Language[] | undefined) => (remove ? list.filter((l) => !remove.includes(l as Language)) : undefined);
const isChoice = (fieldType: Label["fieldType"]) => fieldType === "single" || fieldType === "multi";

function assertUnit(fieldType: Label["fieldType"], unit: string | null | undefined) {
  const ok = fieldType === "number" ? !!unit && (LABEL_UNITS as readonly string[]).includes(unit) : !unit;
  if (!ok) throw unprocessable("BAD_UNIT", `A number label needs one of ${LABEL_UNITS.join(", ")}; other labels have no unit.`);
}

// ---- Specs that use a value ------------------------------------------------------------------

/** Products whose specs hold this value of the label: a single choice equal to it, or a list with it. */
const productsUsing = (labelId: string, key: string, tx: Tx | typeof prisma = prisma) =>
  tx.$queryRaw<{ id: string; subgroupId: string | null; specs: Prisma.JsonValue }[]>`
    SELECT id, "subgroupId", specs FROM "Product" WHERE specs -> ${labelId} @> to_jsonb(${key}::text)`;

/** Puts `into` in place of a value in every product's specs, or removes the value when `into` is null. Returns those products. */
async function replaceValue(labelId: string, key: string, into: string | null, tx: Tx) {
  const rows = await productsUsing(labelId, key, tx);
  for (const row of rows) {
    const specs: Record<string, Prisma.InputJsonValue> = { ...specsOf(row.specs) };
    const value = specs[labelId];
    const next = Array.isArray(value)
      ? [...new Set(value.map((v) => (v === key ? into : v)).filter((v): v is string => typeof v === "string"))]
      : into;
    if (next === null || (Array.isArray(next) && !next.length)) delete specs[labelId];
    else specs[labelId] = next;
    await tx.product.update({ where: { id: row.id }, data: { specs } });
  }
  return rows;
}

/** Merges a value into another approved value of its label: products, subgroups' value lists and conditions follow; the value is retired. */
async function mergeValue(from: LabelValue, intoKey: string, tx: Tx) {
  const into = await tx.labelValue.findUnique({ where: { labelId_key: { labelId: from.labelId, key: intoKey } } });
  if (!into || into.id === from.id || into.status !== "approved") {
    throw unprocessable("BAD_MERGE", "Merge into another approved value of the same label.");
  }
  await replaceValue(from.labelId, from.key, into.key, tx);
  const lists = await tx.subgroupLabel.findMany({ where: { labelId: from.labelId, values: { has: from.key } } });
  for (const row of lists) {
    const values = [...new Set(row.values.map((v) => (v === from.key ? into.key : v)))];
    await tx.subgroupLabel.update({ where: { subgroupId_labelId: { subgroupId: row.subgroupId, labelId: row.labelId } }, data: { values } });
  }
  await tx.subgroupLabel.updateMany({ where: { conditionLabel: from.labelId, conditionValue: from.key }, data: { conditionValue: into.key } });
  return tx.labelValue.update({ where: { id: from.id }, data: { status: "retired", mergedIntoId: into.id } });
}

// ---- Serializers -----------------------------------------------------------------------------

type LabelWithCounts = Label & { _count: { values: number; subgroupLabels: number } };
const labelCounts = { _count: { select: { values: true, subgroupLabels: true } } } as const;

function serializeLabel(label: LabelWithCounts): z.input<typeof C.AdminLabel> {
  return {
    id: label.id,
    name: text(label.name),
    description: label.description === null ? null : text(label.description),
    family: label.family,
    fieldType: label.fieldType,
    unit: label.unit,
    allowSuggestions: label.allowSuggestions,
    imported: label.imported,
    needsReview: label.needsReview as Language[],
    valueCount: label._count.values,
    subgroupCount: label._count.subgroupLabels,
  };
}

async function valuePayload(labelId: string, where: Prisma.LabelValueWhereInput = {}): Promise<z.input<typeof C.AdminValue>[]> {
  const values = await prisma.labelValue.findMany({
    where: { ...where, labelId },
    include: { suggestedBy: { select: { id: true, name: true } } },
    orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
  });
  const counts = await prisma.$queryRaw<{ key: string; n: number }[]>`
    SELECT v.key, count(p.id)::int AS n FROM "LabelValue" v
    JOIN "Product" p ON p.specs -> v."labelId" @> to_jsonb(v.key)
    WHERE v."labelId" = ${labelId} GROUP BY v.key`;
  const byKey = new Map(counts.map((c) => [c.key, c.n]));
  return values.map((v) => ({
    id: v.id,
    key: v.key,
    name: text(v.name),
    sortOrder: v.sortOrder,
    status: v.status,
    mergedIntoId: v.mergedIntoId,
    suggestedBy: v.suggestedBy,
    imported: v.imported,
    needsReview: v.needsReview as Language[],
    productCount: byKey.get(v.key) ?? 0,
  }));
}

async function oneValue(labelId: string, key: string) {
  const [value] = await valuePayload(labelId, { key });
  if (!value) throw notFound("Value");
  return value;
}

async function labelOr404(labelId: string) {
  const label = await prisma.label.findUnique({ where: { id: labelId }, include: labelCounts });
  if (!label) throw notFound("Label");
  return label;
}

function serializeSubgroupLabel(row: SubgroupLabel & { label: Label }): z.input<typeof C.AdminSubgroupLabel> {
  return {
    labelId: row.labelId,
    name: text(row.label.name),
    family: row.label.family,
    fieldType: row.label.fieldType,
    unit: row.label.unit,
    requirement: row.requirement,
    condition: row.conditionLabel && row.conditionValue ? { label: row.conditionLabel, value: row.conditionValue } : null,
    values: row.values,
    filter: row.filter,
    shownOnPage: row.shownOnPage,
    sortOrder: row.sortOrder,
  };
}

async function subgroupOr404(subgroupId: string) {
  const subgroup = await prisma.catalogNode.findUnique({ where: { id: subgroupId } });
  if (!subgroup || subgroup.level !== "subgroup" || subgroup.linkToId) throw notFound("Subgroup");
  return subgroup;
}

const handleTaken = (what: string) => (error: unknown) => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw conflict("KEY_TAKEN", `${what} is already used.`);
  throw error;
};

export function registerCatalogLabelRoutes(api: ApiRouter) {
  // ---- Labels and values ---------------------------------------------------------------------

  api.route({
    method: "get",
    path: "/catalog/labels",
    tags: ["Catalog"],
    summary: "List or find labels",
    access: ["admin"],
    query: z.object({ search: z.string().trim().min(1).max(100).optional() }),
    response: { status: 200, description: "OK, by key.", schema: z.array(C.AdminLabel) },
    handler: async ({ query }) => {
      let ids: string[] | undefined;
      if (query.search) {
        const p = `%${query.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        ids = (
          await prisma.$queryRaw<{ id: string }[]>`
            SELECT id FROM "Label" WHERE id ILIKE ${p} OR name->>'en' ILIKE ${p} OR name->>'ru' ILIKE ${p} OR name->>'tj' ILIKE ${p}`
        ).map((r) => r.id);
      }
      const labels = await prisma.label.findMany({ where: ids && { id: { in: ids } }, include: labelCounts, orderBy: { id: "asc" }, take: 500 });
      return labels.map(serializeLabel);
    },
  });

  api.route({
    method: "get",
    path: "/catalog/labels/{labelId}",
    tags: ["Catalog"],
    summary: "Get a label with its values",
    access: ["admin"],
    params: C.LabelParams,
    response: { status: 200, description: "OK.", schema: C.AdminLabelPage },
    errors: [404],
    handler: async ({ params }) => {
      const label = await labelOr404(params.labelId);
      return { label: serializeLabel(label), values: await valuePayload(label.id), subgroupCount: label._count.subgroupLabels };
    },
  });

  api.route({
    method: "post",
    path: "/catalog/labels",
    tags: ["Catalog"],
    summary: "Add a label",
    access: ["admin"],
    body: C.CreateLabelRequest,
    response: { status: 201, description: "Created.", schema: C.AdminLabel },
    errors: [409, 422],
    handler: async ({ body }) => {
      assertUnit(body.fieldType, body.unit);
      if (body.values?.length && !isChoice(body.fieldType)) throw unprocessable("NOT_A_CHOICE", "Only choice labels have values.");
      if (await prisma.label.findUnique({ where: { id: body.id } })) throw conflict("KEY_TAKEN", `Label "${body.id}" exists.`);
      const { values, description, ...data } = body;
      await prisma.label
        .create({
          data: {
            ...data,
            description: description ?? Prisma.JsonNull,
            unit: body.unit ?? null,
            imported: false,
            values: { create: (values ?? []).map((v, i) => ({ key: v.key, name: v.name, sortOrder: i })) },
          },
        })
        .catch(handleTaken("A value key"));
      return serializeLabel(await labelOr404(body.id));
    },
  });

  api.route({
    method: "patch",
    path: "/catalog/labels/{labelId}",
    tags: ["Catalog"],
    summary: "Edit or review a label",
    access: ["admin"],
    params: C.LabelParams,
    body: C.UpdateLabelRequest,
    response: { status: 200, description: "Updated.", schema: C.AdminLabel },
    errors: [404, 409, 422],
    handler: async ({ params, body }) => {
      const label = await labelOr404(params.labelId);
      const fieldType = body.fieldType ?? label.fieldType;
      const unit = body.unit !== undefined ? body.unit : fieldType === "number" ? label.unit : null;
      assertUnit(fieldType, unit);
      if (fieldType !== label.fieldType) {
        const n = (await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Product" WHERE specs -> ${label.id} IS NOT NULL`)[0]?.n ?? 0;
        if (n) throw conflict("LABEL_IN_USE", `${n} product(s) have a value for it; its kind can't change.`, { products: n });
      }
      const { reviewed, description, ...fields } = body;
      await prisma.label.update({
        where: { id: label.id },
        data: {
          ...fields,
          unit,
          ...(description !== undefined && { description: description ?? Prisma.JsonNull }),
          needsReview: without(label.needsReview, reviewed),
        },
      });
      return serializeLabel(await labelOr404(label.id));
    },
  });

  api.route({
    method: "post",
    path: "/catalog/labels/{labelId}/values",
    tags: ["Catalog"],
    summary: "Add a value to a choice label",
    access: ["admin"],
    params: C.LabelParams,
    body: C.CreateValueRequest,
    response: { status: 201, description: "Created, approved.", schema: C.AdminValue },
    errors: [404, 409, 422],
    handler: async ({ params, body }) => {
      const label = await labelOr404(params.labelId);
      if (!isChoice(label.fieldType)) throw unprocessable("NOT_A_CHOICE", "Only choice labels have values.");
      const last = (await prisma.labelValue.aggregate({ where: { labelId: label.id }, _max: { sortOrder: true } }))._max.sortOrder ?? -1;
      await prisma.labelValue
        .create({ data: { labelId: label.id, key: body.key, name: body.name, sortOrder: body.sortOrder ?? last + 1, status: "approved" } })
        .catch(handleTaken(`Value "${body.key}"`));
      return oneValue(label.id, body.key);
    },
  });

  api.route({
    method: "patch",
    path: "/catalog/labels/{labelId}/values/{valueKey}",
    tags: ["Catalog"],
    summary: "Rename, reorder, retire or review a value",
    access: ["admin"],
    params: C.ValueParams,
    body: C.UpdateValueRequest,
    response: { status: 200, description: "Updated.", schema: C.AdminValue },
    errors: [404],
    handler: async ({ params, body }) => {
      const value = await prisma.labelValue.findUnique({ where: { labelId_key: { labelId: params.labelId, key: params.valueKey } } });
      if (!value) throw notFound("Value");
      const { reviewed, ...fields } = body;
      await prisma.labelValue.update({ where: { id: value.id }, data: { ...fields, needsReview: without(value.needsReview, reviewed) } });
      return oneValue(value.labelId, value.key);
    },
  });

  api.route({
    method: "post",
    path: "/catalog/labels/{labelId}/values/{valueKey}/merge",
    tags: ["Catalog"],
    summary: "Merge a value into another",
    description: "Products' specs, subgroups' value lists and conditions move to `into`; this value is retired.",
    access: ["admin"],
    params: C.ValueParams,
    body: C.MergeRequest,
    response: { status: 200, description: "Merged; the retired value.", schema: C.AdminValue },
    errors: [404, 422],
    handler: async ({ params, body }) => {
      const value = await prisma.labelValue.findUnique({ where: { labelId_key: { labelId: params.labelId, key: params.valueKey } } });
      if (!value) throw notFound("Value");
      await prisma.$transaction((tx) => mergeValue(value, body.into, tx));
      return oneValue(value.labelId, value.key);
    },
  });

  // ---- A subgroup's labels (its fields) -------------------------------------------------------

  api.route({
    method: "get",
    path: "/catalog/subgroups/{subgroupId}/labels",
    tags: ["Catalog"],
    summary: "List a subgroup's labels",
    access: ["admin"],
    params: C.SubgroupParams,
    response: { status: 200, description: "OK, in the subgroup's order.", schema: z.array(C.AdminSubgroupLabel) },
    errors: [404],
    handler: async ({ params }) => {
      const subgroup = await subgroupOr404(params.subgroupId);
      const rows = await prisma.subgroupLabel.findMany({
        where: { subgroupId: subgroup.id },
        include: { label: true },
        orderBy: [{ sortOrder: "asc" }, { labelId: "asc" }],
      });
      return rows.map(serializeSubgroupLabel);
    },
  });

  api.route({
    method: "put",
    path: "/catalog/subgroups/{subgroupId}/labels/{labelId}",
    tags: ["Catalog"],
    summary: "Add a label to a subgroup, or change how the subgroup uses it",
    description: "Products in the subgroup are re-checked; any that become incomplete stay listed.",
    access: ["admin"],
    params: C.SubgroupLabelParams,
    body: C.PutSubgroupLabelRequest,
    response: { status: 200, description: "Saved.", schema: C.PutSubgroupLabelResult },
    errors: [404, 422],
    handler: async ({ params, body }) => {
      const subgroup = await subgroupOr404(params.subgroupId);
      const label = await labelOr404(params.labelId);
      const approved = new Set((await prisma.labelValue.findMany({ where: { labelId: label.id, status: "approved" } })).map((v) => v.key));
      if (body.values.some((v) => !approved.has(v))) throw unprocessable("UNKNOWN_VALUE", "Offer approved values of the label.");
      if ((body.requirement === "conditional") !== !!body.condition) {
        throw unprocessable("BAD_CONDITION", "A conditional label needs a condition, and only it has one.");
      }
      if (body.condition) {
        const on = await prisma.subgroupLabel.findUnique({
          where: { subgroupId_labelId: { subgroupId: subgroup.id, labelId: body.condition.label } },
          include: { label: { include: { values: { where: { key: body.condition.value, status: "approved" } } } } },
        });
        if (!on || on.labelId === label.id || !isChoice(on.label.fieldType) || !on.label.values.length) {
          throw unprocessable("BAD_CONDITION", "The condition is another choice label of this subgroup and one of its values.");
        }
      }
      const data = {
        requirement: body.requirement,
        conditionLabel: body.condition?.label ?? null,
        conditionValue: body.condition?.value ?? null,
        values: [...new Set(body.values)],
        filter: body.filter,
        shownOnPage: body.shownOnPage,
        sortOrder: body.sortOrder,
      };
      const row = await prisma.subgroupLabel.upsert({
        where: { subgroupId_labelId: { subgroupId: subgroup.id, labelId: label.id } },
        create: { subgroupId: subgroup.id, labelId: label.id, ...data },
        update: data,
        include: { label: true },
      });
      const newlyIncomplete = await recomputeIncomplete({ subgroupId: subgroup.id, active: true });
      await recomputeIncomplete({ subgroupId: subgroup.id, active: false });
      return { subgroupLabel: serializeSubgroupLabel(row), newlyIncomplete };
    },
  });

  api.route({
    method: "delete",
    path: "/catalog/subgroups/{subgroupId}/labels/{labelId}",
    tags: ["Catalog"],
    summary: "Take a label off a subgroup",
    access: ["admin"],
    params: C.SubgroupLabelParams,
    query: C.DeleteSubgroupLabelQuery,
    response: { status: 204, description: "Removed." },
    errors: [404, 409],
    handler: async ({ params, query }) => {
      const row = await prisma.subgroupLabel.findUnique({
        where: { subgroupId_labelId: { subgroupId: params.subgroupId, labelId: params.labelId } },
      });
      if (!row) throw notFound("Subgroup label");
      const dependents = await prisma.subgroupLabel.findMany({ where: { subgroupId: row.subgroupId, conditionLabel: row.labelId } });
      if (dependents.length) {
        throw conflict("LABEL_IS_CONDITION", "Other labels of this subgroup depend on it.", { labels: dependents.map((d) => d.labelId) });
      }
      const n =
        (
          await prisma.$queryRaw<{ n: number }[]>`
            SELECT count(*)::int AS n FROM "Product" WHERE "subgroupId" = ${row.subgroupId} AND specs -> ${row.labelId} IS NOT NULL`
        )[0]?.n ?? 0;
      if (n && !query.confirm) throw conflict("LABEL_IN_USE", `${n} product(s) have a value for it; send confirm=true to remove them.`, { products: n });
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          UPDATE "Product" SET specs = specs - ${row.labelId}::text
          WHERE "subgroupId" = ${row.subgroupId} AND specs -> ${row.labelId} IS NOT NULL`;
        await tx.subgroupLabel.delete({ where: { subgroupId_labelId: { subgroupId: row.subgroupId, labelId: row.labelId } } });
      });
      await recomputeIncomplete({ subgroupId: row.subgroupId });
    },
  });

  registerSuggestionRoutes(api);
}

// ---- Suggestions, moves, incomplete products ---------------------------------------------------

const pendingOr404 = async (valueId: string) => {
  const value = await prisma.labelValue.findUnique({ where: { id: valueId } });
  if (!value || value.status !== "pending") throw notFound("Suggestion");
  return value;
};

function registerSuggestionRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/catalog/suggestions",
    tags: ["Catalog"],
    summary: "List suppliers' suggested values and products filed in a catch-all subgroup",
    access: ["admin"],
    response: { status: 200, description: "OK, oldest first; at most 200 of each.", schema: C.Suggestions },
    handler: async () => {
      const pending = await prisma.labelValue.findMany({
        where: { status: "pending" },
        include: { suggestedBy: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
        take: 200,
      });
      const values = [];
      for (const value of pending) {
        const used = await productsUsing(value.labelId, value.key);
        const products = await prisma.product.findMany({ where: { id: { in: used.map((u) => u.id) } }, select: { id: true, name: true } });
        values.push({
          id: value.id,
          label: value.labelId,
          key: value.key,
          text: text(value.name).en,
          supplier: value.suggestedBy,
          products: products.map((p) => ({ id: p.id, name: text(p.name) })),
        });
      }
      const fallbackProducts = await prisma.product.findMany({
        where: { subgroup: { fallback: true } },
        include: { supplier: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
        take: 200,
      });
      const tree = await loadTree();
      const fallbacks = fallbackProducts.flatMap((p) => {
        const subgroup = tree.byId.get(p.subgroupId!);
        if (!subgroup) return [];
        return [
          {
            product: { id: p.id, name: text(p.name), classNote: p.classNote },
            supplier: p.supplier,
            subgroup: { id: subgroup.id, name: text(subgroup.name), path: pathOf(tree, subgroup).map((n) => ({ id: n.id, name: text(n.name) })) },
          },
        ];
      });
      return { values, fallbacks };
    },
  });

  api.route({
    method: "post",
    path: "/catalog/suggestions/{valueId}/approve",
    tags: ["Catalog"],
    summary: "Approve a suggested value",
    description: "Optionally with a real key and names; products follow the key, and the subgroups they sit in offer it from now on.",
    access: ["admin"],
    params: C.SuggestionParams,
    body: C.ApproveSuggestionRequest,
    response: { status: 200, description: "Approved.", schema: C.AdminValue },
    errors: [404, 409],
    handler: async ({ params, body }) => {
      const value = await pendingOr404(params.valueId);
      const key = body.key ?? value.key;
      if (key !== value.key && (await prisma.labelValue.findUnique({ where: { labelId_key: { labelId: value.labelId, key } } }))) {
        throw conflict("KEY_TAKEN", `Value "${key}" exists.`);
      }
      await prisma.$transaction(async (tx) => {
        const last = (await tx.labelValue.aggregate({ where: { labelId: value.labelId, status: "approved" }, _max: { sortOrder: true } }))._max.sortOrder ?? -1;
        await tx.labelValue.update({
          where: { id: value.id },
          data: { key, ...(body.name && { name: body.name }), status: "approved", sortOrder: last + 1, needsReview: [] },
        });
        const used = key === value.key ? await productsUsing(value.labelId, key, tx) : await replaceValue(value.labelId, value.key, key, tx);
        // Subgroups that offer a chosen few values offer this one too.
        const subgroupIds = [...new Set(used.map((u) => u.subgroupId).filter((id): id is string => !!id))];
        const lists = await tx.subgroupLabel.findMany({ where: { labelId: value.labelId, subgroupId: { in: subgroupIds } } });
        for (const row of lists.filter((r) => r.values.length && !r.values.includes(key))) {
          await tx.subgroupLabel.update({
            where: { subgroupId_labelId: { subgroupId: row.subgroupId, labelId: row.labelId } },
            data: { values: [...row.values, key] },
          });
        }
      });
      return oneValue(value.labelId, key);
    },
  });

  api.route({
    method: "post",
    path: "/catalog/suggestions/{valueId}/merge",
    tags: ["Catalog"],
    summary: "Merge a suggested value into an approved one",
    access: ["admin"],
    params: C.SuggestionParams,
    body: C.MergeRequest,
    response: { status: 200, description: "Merged; the retired suggestion.", schema: C.AdminValue },
    errors: [404, 422],
    handler: async ({ params, body }) => {
      const value = await pendingOr404(params.valueId);
      await prisma.$transaction((tx) => mergeValue(value, body.into, tx));
      return oneValue(value.labelId, value.key);
    },
  });

  api.route({
    method: "post",
    path: "/catalog/suggestions/{valueId}/reject",
    tags: ["Catalog"],
    summary: "Reject a suggested value",
    description: "It is removed from the products that used it, each of which gets the reason as its catalog notice.",
    access: ["admin"],
    params: C.SuggestionParams,
    body: C.RejectSuggestionRequest,
    response: { status: 204, description: "Rejected." },
    errors: [404],
    handler: async ({ params, body }) => {
      const value = await pendingOr404(params.valueId);
      const used = await prisma.$transaction(async (tx) => {
        const rows = await replaceValue(value.labelId, value.key, null, tx);
        await tx.product.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { catalogNotice: body.reason } });
        await tx.labelValue.delete({ where: { id: value.id } });
        return rows;
      });
      await recomputeIncomplete({ id: { in: used.map((r) => r.id) } });
    },
  });

  api.route({
    method: "post",
    path: "/catalog/products/{productId}/move",
    tags: ["Catalog"],
    summary: "Move a product to another subgroup",
    description:
      "It keeps the specs the new subgroup also uses (of a choice label, the values it offers there); the rest are dropped and the class note is cleared. The product stays listed.",
    access: ["admin"],
    params: C.ProductParams,
    body: C.MoveProductRequest,
    response: { status: 200, description: "Moved.", schema: C.AdminCatalogProduct },
    errors: [404, 422],
    handler: async ({ params, body }) => {
      const product = await prisma.product.findUnique({ where: { id: params.productId } });
      if (!product) throw notFound("Product");
      const subgroup = await prisma.catalogNode.findUnique({ where: { id: body.subgroupId } });
      if (!subgroup || subgroup.level !== "subgroup" || subgroup.linkToId) {
        throw unprocessable("UNKNOWN_SUBGROUP", `Subgroup "${body.subgroupId}" does not exist.`);
      }
      // The product's supplier keeps their own pending values where the new subgroup takes suggestions.
      const rules = (await subgroupLabels(subgroup.id, { supplierId: product.supplierId })).map((r) => r.field);
      const specs = specsForMove(specsOf(product.specs), rules);
      const moved = await prisma.product.update({
        where: { id: product.id },
        data: { subgroupId: subgroup.id, specs, classNote: null, incomplete: missingRequired(rules, specs).length > 0 },
        include: { supplier: { select: { id: true, name: true } } },
      });
      return {
        id: moved.id,
        name: text(moved.name),
        supplier: moved.supplier,
        subgroupId: moved.subgroupId,
        specs: specsOf(moved.specs),
        incomplete: moved.incomplete,
        active: moved.active,
        classNote: moved.classNote,
        catalogNotice: moved.catalogNotice,
      };
    },
  });

  api.route({
    method: "get",
    path: "/catalog/incomplete",
    tags: ["Catalog"],
    summary: "List listed products that miss required specs",
    access: ["admin"],
    query: z.object({ supplierId: z.string().optional() }),
    response: { status: 200, description: "OK, oldest change first; at most 200.", schema: z.array(C.IncompleteProduct) },
    handler: async ({ query }) => {
      const products = await prisma.product.findMany({
        where: { active: true, incomplete: true, supplierId: query.supplierId },
        include: { supplier: { select: { id: true, name: true } } },
        orderBy: { updatedAt: "asc" },
        take: 200,
      });
      const items = [];
      for (const p of products) {
        items.push({ product: { id: p.id, name: text(p.name), subgroupId: p.subgroupId }, supplier: p.supplier, missing: await missingFor(p) });
      }
      return items;
    },
  });
}
