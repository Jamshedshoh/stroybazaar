-- Three levels: Category → Group → Subgroup (docs/superpowers/specs/2026-12-25-three-level-catalog-design.md).
-- Product types and departments go. Every product of a type moves to the type's subgroup, and each
-- subgroup's fields become the merge of its types' fields:
--   * required only if every type required it;
--   * conditional only if every type had it conditional on the same value;
--   * optional if every type that has it had it optional;
--   * recommended otherwise;
--   * the allowed values are the union (all values if any type allowed all of them);
--   * a buyer filter and shown on the page if any type had it so; ordered by the earliest place it had.
-- A subgroup becomes its category's catch-all when it held the catch-all (fallback) type, and is hidden
-- when every type in it was hidden. Shortcuts to a type now point at its subgroup; shortcuts among the
-- types are removed. Categories become the top of the tree.

-- 1. The subgroups' fields.
CREATE TABLE "SubgroupLabel" (
    "subgroupId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "requirement" "LabelRequirement" NOT NULL DEFAULT 'optional',
    "conditionLabel" TEXT,
    "conditionValue" TEXT,
    "values" TEXT[],
    "filter" BOOLEAN NOT NULL DEFAULT false,
    "shownOnPage" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SubgroupLabel_pkey" PRIMARY KEY ("subgroupId","labelId")
);

WITH "types" AS (
  SELECT t."id" AS "typeId", t."parentId" AS "subgroupId"
  FROM "CatalogNode" t
  JOIN "CatalogNode" s ON s."id" = t."parentId" AND s."level" = 'subgroup'
  WHERE t."level" = 'productType' AND t."linkToId" IS NULL
),
"typeCount" AS (
  SELECT "subgroupId", count(*) AS "n" FROM "types" GROUP BY "subgroupId"
),
"rules" AS (
  SELECT ty."subgroupId", r.*
  FROM "ProductTypeLabel" r
  JOIN "types" ty ON ty."typeId" = r."productTypeId"
),
"merged" AS (
  SELECT
    r."subgroupId",
    r."labelId",
    count(*) = c."n" AND bool_and(r."requirement" = 'required') AS "required",
    count(*) = c."n" AND bool_and(r."requirement" = 'conditional')
      AND min(r."conditionLabel") = max(r."conditionLabel") AND min(r."conditionValue") = max(r."conditionValue") AS "conditional",
    bool_and(r."requirement" = 'optional') AS "optional",
    min(r."conditionLabel") AS "conditionLabel",
    min(r."conditionValue") AS "conditionValue",
    bool_or(cardinality(r."values") = 0) AS "allValues",
    bool_or(r."filter") AS "filter",
    bool_or(r."shownOnPage") AS "shownOnPage",
    min(r."sortOrder") AS "sortOrder"
  FROM "rules" r
  JOIN "typeCount" c ON c."subgroupId" = r."subgroupId"
  GROUP BY r."subgroupId", r."labelId", c."n"
),
"unionValues" AS (
  SELECT r."subgroupId", r."labelId", array_agg(DISTINCT v ORDER BY v) AS "values"
  FROM "rules" r, unnest(r."values") AS v
  GROUP BY r."subgroupId", r."labelId"
)
INSERT INTO "SubgroupLabel" ("subgroupId", "labelId", "requirement", "conditionLabel", "conditionValue", "values", "filter", "shownOnPage", "sortOrder")
SELECT
  m."subgroupId",
  m."labelId",
  (CASE WHEN m."required" THEN 'required' WHEN m."conditional" THEN 'conditional' WHEN m."optional" THEN 'optional' ELSE 'recommended' END)::"LabelRequirement",
  CASE WHEN m."conditional" THEN m."conditionLabel" END,
  CASE WHEN m."conditional" THEN m."conditionValue" END,
  CASE WHEN m."allValues" THEN '{}'::TEXT[] ELSE coalesce(u."values", '{}'::TEXT[]) END,
  m."filter",
  m."shownOnPage",
  m."sortOrder"
FROM "merged" m
LEFT JOIN "unionValues" u ON u."subgroupId" = m."subgroupId" AND u."labelId" = m."labelId";

-- 2. Products move to their type's subgroup; the supplier's note on a catch-all product stays.
ALTER TABLE "Product" ADD COLUMN "subgroupId" TEXT;
UPDATE "Product" p SET "subgroupId" = t."parentId"
FROM "CatalogNode" t
WHERE t."id" = p."productTypeId" AND t."level" = 'productType';
ALTER TABLE "Product" RENAME COLUMN "typeNote" TO "classNote";

-- 3. What the subgroups take over from their types.
UPDATE "CatalogNode" s SET "fallback" = true
WHERE s."level" = 'subgroup' AND EXISTS (
  SELECT 1 FROM "CatalogNode" t WHERE t."parentId" = s."id" AND t."level" = 'productType' AND t."linkToId" IS NULL AND t."fallback");
UPDATE "CatalogNode" s SET "hidden" = true
WHERE s."level" = 'subgroup'
  AND EXISTS (SELECT 1 FROM "CatalogNode" t WHERE t."parentId" = s."id" AND t."level" = 'productType' AND t."linkToId" IS NULL)
  AND NOT EXISTS (SELECT 1 FROM "CatalogNode" t WHERE t."parentId" = s."id" AND t."level" = 'productType' AND t."linkToId" IS NULL AND NOT t."hidden");
-- A pass-through subgroup is skipped in navigation, so its group lists its products: only a group's
-- only entry can be one.
UPDATE "CatalogNode" s SET "passThrough" = false
WHERE s."level" = 'subgroup' AND s."passThrough"
  AND EXISTS (SELECT 1 FROM "CatalogNode" o WHERE o."parentId" = s."parentId" AND o."id" <> s."id");

-- 4. Shortcuts.
DELETE FROM "CatalogNode" WHERE "level" = 'productType' AND "linkToId" IS NOT NULL;
UPDATE "CatalogNode" sc SET "linkToId" = t."parentId"
FROM "CatalogNode" t
WHERE sc."linkToId" = t."id" AND t."level" = 'productType';
DELETE FROM "CatalogNode" WHERE "linkToId" IN (SELECT "id" FROM "CatalogNode" WHERE "level" = 'department');

-- 5. The types go.
DROP TABLE "ProductTypeLabel";
ALTER TABLE "Product" DROP CONSTRAINT "Product_productTypeId_fkey";
DROP INDEX "Product_productTypeId_idx";
ALTER TABLE "Product" DROP COLUMN "productTypeId";
DELETE FROM "CatalogNode" WHERE "level" = 'productType';

-- 6. Categories become the top of the tree, numbered in their old order (department by department),
-- and the departments go.
UPDATE "CatalogNode" c SET "sortOrder" = o."place"
FROM (
  SELECT c."id", (row_number() OVER (ORDER BY d."sortOrder", d."id", c."sortOrder", c."id") - 1)::INTEGER AS "place"
  FROM "CatalogNode" c LEFT JOIN "CatalogNode" d ON d."id" = c."parentId"
  WHERE c."level" = 'category'
) o
WHERE c."id" = o."id";
UPDATE "CatalogNode" SET "parentId" = NULL WHERE "level" = 'category';
UPDATE "CatalogNode" n SET "ancestorIds" = n."ancestorIds"[2:]
WHERE n."ancestorIds"[1] IN (SELECT "id" FROM "CatalogNode" WHERE "level" = 'department');
DELETE FROM "CatalogNode" WHERE "level" = 'department';

-- 7. The level list without them.
CREATE TYPE "CatalogLevel_new" AS ENUM ('category', 'group', 'subgroup');
ALTER TABLE "CatalogNode" ALTER COLUMN "level" TYPE "CatalogLevel_new" USING ("level"::text::"CatalogLevel_new");
ALTER TYPE "CatalogLevel" RENAME TO "CatalogLevel_old";
ALTER TYPE "CatalogLevel_new" RENAME TO "CatalogLevel";
DROP TYPE "CatalogLevel_old";

-- 8. Keys and indexes.
CREATE INDEX "SubgroupLabel_labelId_idx" ON "SubgroupLabel"("labelId");
CREATE INDEX "Product_subgroupId_idx" ON "Product"("subgroupId");
ALTER TABLE "SubgroupLabel" ADD CONSTRAINT "SubgroupLabel_subgroupId_fkey" FOREIGN KEY ("subgroupId") REFERENCES "CatalogNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubgroupLabel" ADD CONSTRAINT "SubgroupLabel_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "Label"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_subgroupId_fkey" FOREIGN KEY ("subgroupId") REFERENCES "CatalogNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 9. Merged fields never require more than a product's own type did, so a complete product stays
-- complete; an incomplete one is complete now when no required field, and no conditional one whose
-- condition holds, is empty.
UPDATE "Product" p SET "incomplete" = false
WHERE p."incomplete" AND p."subgroupId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "SubgroupLabel" r
  WHERE r."subgroupId" = p."subgroupId"
    AND (r."requirement" = 'required'
      OR (r."requirement" = 'conditional' AND coalesce(p."specs" -> r."conditionLabel" @> to_jsonb(r."conditionValue"), false)))
    AND (p."specs" -> r."labelId" IS NULL
      OR jsonb_typeof(p."specs" -> r."labelId") = 'null'
      OR (jsonb_typeof(p."specs" -> r."labelId") = 'string' AND btrim(p."specs" ->> r."labelId") = '')
      OR (jsonb_typeof(p."specs" -> r."labelId") = 'array' AND jsonb_array_length(p."specs" -> r."labelId") = 0)));
