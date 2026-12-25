import { z } from "@stroybazaar/server";
import { CATALOG_KEY } from "@stroybazaar/shared";
import { Language, LocalizedText } from "./schemas";

export const CatalogKey = z
  .string()
  .regex(CATALOG_KEY, "Use lower-case letters, digits and single dashes, like portland-cement.")
  .max(80)
  .openapi({ example: "portland-cement" });

const Required = z.string().trim().min(1, "Every language needs text.").max(200);
/** A name in all three languages, none empty. */
export const CatalogName = z.object({ en: Required, ru: Required, tj: Required }).openapi("CatalogName");

export const CatalogLevel = z.enum(["department", "category", "group", "subgroup", "productType"]).openapi("CatalogLevel");

const Icon = z
  .string()
  .nullable()
  .openapi({ example: "layers", description: "A built-in icon name, or `media:<id>` of a library image. null inherits the parent's." });

export const AdminNode = z
  .object({
    id: CatalogKey,
    level: CatalogLevel,
    name: LocalizedText,
    icon: Icon,
    sortOrder: z.number().int(),
    hidden: z.boolean().openapi({ description: "Hidden from buyers with everything under it; products stay listed elsewhere." }),
    passThrough: z.boolean().openapi({ description: "Buyers skip this level and see its children." }),
    showOnHome: z.boolean(),
    fallback: z.boolean().openapi({ description: "The category's catch-all product type." }),
    linkToId: z.string().nullable().openapi({ description: "Set for a shortcut to another node." }),
    imported: z.boolean().openapi({ description: "Came from the catalog files; can be hidden but not deleted." }),
    needsReview: z.array(Language).openapi({ description: "Languages whose text still needs a check." }),
    childCount: z.number().int(),
    productCount: z.number().int().openapi({ description: "Products of any state under it." }),
  })
  .openapi("AdminNode");

export const AdminNodeRef = z.object({ id: z.string(), name: LocalizedText }).openapi("AdminNodeRef");

export const AdminNodeListItem = AdminNode.extend({
  path: z.array(AdminNodeRef).openapi({ description: "Root first, ending with the node; every level." }),
}).openapi("AdminNodeListItem");

export const AdminNodePage = z
  .object({ node: AdminNode, path: z.array(AdminNodeRef), children: z.array(AdminNode) })
  .openapi("AdminNodePage");

export const NodeParams = z.object({ nodeId: z.string().min(1) });

export const ListNodesQuery = z.object({
  parentId: z.string().optional().openapi({ description: "Whose children to list; departments without it." }),
  search: z.string().trim().min(1).max(100).optional().openapi({ description: "Up to 50 matches at any level, by name or key." }),
});

export const CreateNodeRequest = z
  .object({
    id: CatalogKey,
    parentId: z.string().nullable().openapi({ description: "null for a department." }),
    level: CatalogLevel.openapi({ description: "Exactly one below the parent's (422 `WRONG_LEVEL`)." }),
    name: CatalogName,
    icon: Icon.optional(),
    sortOrder: z.number().int().optional().openapi({ description: "Last among its siblings when left out." }),
    linkToId: z
      .string()
      .optional()
      .openapi({ description: "Makes a shortcut to this node (not another shortcut, a department or its own parent; 422 `BAD_SHORTCUT`)." }),
  })
  .openapi("CreateNodeRequest");

export const UpdateNodeRequest = z
  .object({
    name: CatalogName.optional(),
    icon: Icon.optional(),
    sortOrder: z.number().int().optional(),
    hidden: z.boolean().optional(),
    passThrough: z.boolean().optional().openapi({ description: "Categories, groups and subgroups only." }),
    showOnHome: z.boolean().optional(),
    fallback: z.boolean().optional().openapi({ description: "Product types only." }),
    parentId: z
      .string()
      .optional()
      .openapi({ description: "Moves it under a parent one level up (not itself or below it: 422 `BAD_MOVE`); it goes last there." }),
    reviewed: z.array(Language).optional().openapi({ description: "Languages checked: they are taken off `needsReview`." }),
  })
  .openapi("UpdateNodeRequest");

export const AdminUnit = z
  .object({
    id: CatalogKey,
    name: LocalizedText,
    aliases: z.array(z.string()),
    sortOrder: z.number().int(),
    hidden: z.boolean().openapi({ description: "Not offered for new products." }),
    imported: z.boolean(),
    needsReview: z.array(Language),
    productCount: z.number().int(),
  })
  .openapi("AdminUnit");

const Aliases = z.array(z.string().trim().min(1).max(30)).max(20).openapi({ description: "Spellings suppliers may type, e.g. кг." });

export const CreateUnitRequest = z
  .object({ id: CatalogKey.openapi({ example: "kg" }), name: CatalogName, aliases: Aliases.optional(), sortOrder: z.number().int().optional() })
  .openapi("CreateUnitRequest");

export const UpdateUnitRequest = z
  .object({
    name: CatalogName.optional(),
    aliases: Aliases.optional(),
    sortOrder: z.number().int().optional(),
    hidden: z.boolean().optional(),
    reviewed: z.array(Language).optional(),
  })
  .openapi("UpdateUnitRequest");

export const UnitParams = z.object({ unitId: z.string().min(1) });

export const ReviewKind = z.enum(["node", "label", "value", "unit"]).openapi("ReviewKind");
export const ReviewItem = z
  .object({
    kind: ReviewKind,
    id: z.string().openapi({ description: "The node, label or unit key; for a value, its key within `labelId`." }),
    labelId: z.string().optional(),
    name: LocalizedText,
    needsReview: z.array(Language),
  })
  .openapi("ReviewItem");
export const ReviewQuery = z.object({ language: Language.optional(), kind: ReviewKind.optional() });

// ---- Labels, values, type labels, suggestions -------------------------------------------------

export const LabelFamily = z
  .enum(["P1", "P2", "P3", "P4", "P5", "P6"])
  .openapi("LabelFamily", { description: "P1 identity, P2 material, P3 use, P4 performance, P5 dimensions, P6 packaging and logistics." });
export const LabelFieldType = z.enum(["single", "multi", "number", "boolean", "text"]).openapi("LabelFieldType");
export const Requirement = z.enum(["required", "conditional", "recommended", "optional"]).openapi("Requirement");
export const ValueStatus = z.enum(["approved", "pending", "retired"]).openapi("ValueStatus");

const LabelUnit = z.string().nullable().openapi({ example: "mm", description: "For number labels only: mm, m, m², m³, kg, t, L, V, A, W, °C, bar, MPa or %." });

export const AdminLabel = z
  .object({
    id: CatalogKey,
    name: LocalizedText,
    description: LocalizedText.nullable(),
    family: LabelFamily,
    fieldType: LabelFieldType,
    unit: z.string().nullable(),
    allowSuggestions: z.boolean().openapi({ description: "Suppliers may suggest values that aren't listed." }),
    imported: z.boolean(),
    needsReview: z.array(Language),
    valueCount: z.number().int(),
    typeCount: z.number().int().openapi({ description: "Product types that use it." }),
  })
  .openapi("AdminLabel");

export const AdminValue = z
  .object({
    id: z.string(),
    key: CatalogKey,
    name: LocalizedText,
    sortOrder: z.number().int(),
    status: ValueStatus,
    mergedIntoId: z.string().nullable(),
    suggestedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
    imported: z.boolean(),
    needsReview: z.array(Language),
    productCount: z.number().int(),
  })
  .openapi("AdminValue");

export const AdminLabelPage = z
  .object({ label: AdminLabel, values: z.array(AdminValue), typeCount: z.number().int() })
  .openapi("AdminLabelPage");

export const LabelParams = z.object({ labelId: z.string().min(1) });
export const ValueParams = z.object({ labelId: z.string().min(1), valueKey: z.string().min(1) });

export const CreateLabelRequest = z
  .object({
    id: CatalogKey,
    name: CatalogName,
    description: CatalogName.nullable().optional(),
    family: LabelFamily,
    fieldType: LabelFieldType,
    unit: LabelUnit.optional(),
    allowSuggestions: z.boolean().optional(),
    values: z.array(z.object({ key: CatalogKey, name: CatalogName })).max(500).optional(),
  })
  .openapi("CreateLabelRequest");

export const UpdateLabelRequest = z
  .object({
    name: CatalogName.optional(),
    description: CatalogName.nullable().optional(),
    family: LabelFamily.optional(),
    unit: LabelUnit.optional(),
    allowSuggestions: z.boolean().optional(),
    fieldType: LabelFieldType.optional().openapi({ description: "Refused while any product has a value for it (409 `LABEL_IN_USE`)." }),
    reviewed: z.array(Language).optional(),
  })
  .openapi("UpdateLabelRequest");

export const CreateValueRequest = z
  .object({ key: CatalogKey, name: CatalogName, sortOrder: z.number().int().optional() })
  .openapi("CreateValueRequest");

export const UpdateValueRequest = z
  .object({
    name: CatalogName.optional(),
    sortOrder: z.number().int().optional(),
    status: z.enum(["approved", "retired"]).optional().openapi({ description: "A retired value isn't offered or filtered by; products keep it." }),
    reviewed: z.array(Language).optional(),
  })
  .openapi("UpdateValueRequest");

export const MergeRequest = z
  .object({ into: z.string().min(1).openapi({ description: "The key of another approved value of the same label." }) })
  .openapi("MergeRequest");

export const AdminTypeLabel = z
  .object({
    labelId: z.string(),
    name: LocalizedText,
    family: LabelFamily,
    fieldType: LabelFieldType,
    unit: z.string().nullable(),
    requirement: Requirement,
    condition: z.object({ label: z.string(), value: z.string() }).nullable(),
    values: z.array(z.string()).openapi({ description: "The values this type offers; empty offers all of the label's." }),
    filter: z.boolean(),
    shownOnPage: z.boolean(),
    sortOrder: z.number().int(),
  })
  .openapi("AdminTypeLabel");

export const TypeParams = z.object({ typeId: z.string().min(1) });
export const TypeLabelParams = z.object({ typeId: z.string().min(1), labelId: z.string().min(1) });

export const PutTypeLabelRequest = z
  .object({
    requirement: Requirement,
    condition: z
      .object({ label: z.string(), value: z.string() })
      .nullable()
      .openapi({ description: "For a conditional label: another choice label of the type and one of its values (422 `BAD_CONDITION`)." }),
    values: z.array(z.string()).openapi({ description: "Approved values of the label (422 `UNKNOWN_VALUE`); empty offers all." }),
    filter: z.boolean(),
    shownOnPage: z.boolean(),
    sortOrder: z.number().int(),
  })
  .openapi("PutTypeLabelRequest");

export const PutTypeLabelResult = z
  .object({
    typeLabel: AdminTypeLabel,
    newlyIncomplete: z.number().int().openapi({ description: "Listed products that became incomplete; they stay listed." }),
  })
  .openapi("PutTypeLabelResult");

export const DeleteTypeLabelQuery = z.object({
  confirm: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional()
    .openapi({ description: "Needed when products have a value for it (409 `LABEL_IN_USE` with `details.products`); their values are removed." }),
});

const ProductRef = z.object({ id: z.string(), name: LocalizedText });
const SupplierRef = z.object({ id: z.string(), name: z.string() });

export const Suggestions = z
  .object({
    values: z.array(
      z.object({ id: z.string(), label: z.string(), key: z.string(), text: z.string(), supplier: SupplierRef.nullable(), products: z.array(ProductRef) }),
    ),
    fallbacks: z.array(
      z.object({
        product: ProductRef.extend({ typeNote: z.string().nullable() }),
        supplier: SupplierRef,
        productType: z.object({ id: z.string(), name: LocalizedText, path: z.array(AdminNodeRef) }),
      }),
    ),
  })
  .openapi("CatalogSuggestions");

export const SuggestionParams = z.object({ valueId: z.string().min(1) });
export const ApproveSuggestionRequest = z
  .object({
    key: CatalogKey.optional().openapi({ description: "A real key in place of the s-… one; products follow it." }),
    name: CatalogName.optional(),
  })
  .openapi("ApproveSuggestionRequest");
export const RejectSuggestionRequest = z
  .object({ reason: z.string().trim().min(1).max(300).openapi({ description: "Shown to the supplier on each product that used it." }) })
  .openapi("RejectSuggestionRequest");

export const AdminCatalogProduct = z
  .object({
    id: z.string(),
    name: LocalizedText,
    supplier: SupplierRef,
    productTypeId: z.string().nullable(),
    specs: z.record(z.string(), z.unknown()),
    incomplete: z.boolean(),
    active: z.boolean(),
    typeNote: z.string().nullable(),
    catalogNotice: z.string().nullable(),
  })
  .openapi("AdminCatalogProduct");

export const ProductParams = z.object({ productId: z.string().min(1) });
export const MoveProductRequest = z.object({ productTypeId: z.string().min(1) }).openapi("MoveProductRequest");

export const IncompleteProduct = z
  .object({
    product: ProductRef.extend({ productTypeId: z.string().nullable() }),
    supplier: SupplierRef,
    missing: z.array(z.string()).openapi({ description: "Required labels without a value." }),
  })
  .openapi("IncompleteProduct");
