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
