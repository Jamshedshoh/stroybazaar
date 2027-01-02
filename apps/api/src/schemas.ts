import { City as CityEnum } from "@stroybazaar/db";
import { z, orderTermsSchema } from "@stroybazaar/server";

// Component names match the original hand-written contract so existing mobile clients keep working.

const DateTime = z.string().openapi({ format: "date-time", example: "2026-11-17T09:30:00.000Z" });
const DateOnly = z.string().openapi({ format: "date", example: "2026-11-25" });
const Money = z.number().openapi({ format: "float", description: "Amount in TJS (Somoni)." });
const Id = (example: string) => z.string().min(1).openapi({ example });

export const Phone = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone must be in E.164 format, e.g. +992925550101")
  .openapi({ example: "+992925550101", description: "E.164 format." });

export const Language = z.enum(["en", "ru", "tj"]).openapi("Language");

export const City = z.enum(CityEnum).openapi("City", { example: "dushanbe" });

export const LocalizedText = z
  .object({ en: z.string(), ru: z.string(), tj: z.string() })
  .openapi("LocalizedText");

// ---- Product catalog -------------------------------------------------------------------------

export const CatalogLevel = z.enum(["department", "category", "group", "subgroup", "productType"]).openapi("CatalogLevel");
export const LabelFamily = z
  .enum(["P1", "P2", "P3", "P4", "P5", "P6"])
  .openapi("LabelFamily", { description: "P1 identity, P2 material, P3 use, P4 performance, P5 dimensions, P6 packaging and logistics." });
export const LabelFieldType = z.enum(["single", "multi", "number", "boolean", "text"]).openapi("LabelFieldType");

export const CatalogIcon = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("builtin"), name: z.string().openapi({ example: "layers", description: "A name from the built-in icon set." }) }),
    z.object({ kind: z.literal("image"), url: z.string().openapi({ format: "uri" }) }),
  ])
  .openapi("CatalogIcon");

export const CatalogNodeRef = z.object({ id: Id("portland-cement"), name: LocalizedText }).openapi("CatalogNodeRef");

export const CatalogNodeCard = z
  .object({
    id: Id("cement"),
    level: CatalogLevel,
    name: LocalizedText,
    icon: CatalogIcon.nullable().openapi({ description: "The node's icon, or its nearest ancestor's." }),
    count: z.number().int().openapi({ description: "Listed products under this node (in the requested city)." }),
    linkToId: z
      .string()
      .nullable()
      .openapi({ description: "Set for a shortcut: open this node instead. Its count is the target's." }),
  })
  .openapi("CatalogNodeCard");

export const CatalogNodePage = z
  .object({
    node: CatalogNodeCard,
    path: z.array(CatalogNodeRef).openapi({ description: "Root first, ending with this node; pass-through levels are left out." }),
    children: z.array(CatalogNodeCard).openapi({ description: "Non-empty children in sort order; pass-through levels show their children." }),
  })
  .openapi("CatalogNodePage");

export const SubgroupMatch = z
  .object({
    id: Id("cements"),
    name: LocalizedText,
    path: z.array(CatalogNodeRef).openapi({ description: "Category, group (unless pass-through) and the subgroup." }),
    fallback: z.boolean().openapi({ description: "The category's catch-all subgroup (\"Other …\")." }),
  })
  .openapi("SubgroupMatch");

export const ProductSuggestion = z
  .object({
    id: Id("p-1"),
    name: LocalizedText,
    unit: LocalizedText,
    supplierName: z.string().openapi({ example: "Cement Yard" }),
    category: LocalizedText.nullable().openapi({ description: "The catalog category it is in; null when it isn't placed yet." }),
  })
  .openapi("ProductSuggestion");

const FacetBase = { label: Id("finish"), name: LocalizedText, family: LabelFamily };
export const Facet = z
  .discriminatedUnion("kind", [
    z.object({
      ...FacetBase,
      kind: z.literal("values"),
      options: z.array(z.object({ value: Id("matte"), name: LocalizedText, count: z.number().int() })),
    }),
    z.object({ ...FacetBase, kind: z.literal("range"), min: z.number(), max: z.number(), unit: z.string().nullable().openapi({ example: "mm" }) }),
    z.object({ ...FacetBase, kind: z.literal("boolean"), count: z.number().int() }),
  ])
  .openapi("Facet");

export const CatalogFacets = z
  .object({
    facets: z.array(Facet).openapi({ description: "The filters that matter most here; each is counted without its own selection." }),
    more: z.array(Facet),
    price: z
      .object({ min: Money, max: Money, unit: LocalizedText })
      .nullable()
      .openapi({ description: "null when the matched products are sold in different units." }),
  })
  .openapi("CatalogFacets");

export const SpecDisplay = z
  .object({
    label: Id("finish"),
    name: LocalizedText,
    family: LabelFamily,
    fieldType: LabelFieldType,
    unit: z.string().nullable().openapi({ example: "mm" }),
    values: z.array(z.object({ key: z.string(), name: LocalizedText })).optional(),
    number: z.number().optional(),
    boolean: z.boolean().optional(),
    text: z.string().optional(),
  })
  .openapi("SpecDisplay");

export const CatalogNodeParams = z.object({ nodeId: Id("cement") });
export const CityQuery = z.object({ city: City.optional().openapi({ description: "Count only products of suppliers serving this city." }) });

export const Supplier = z
  .object({
    id: Id("sup-1"),
    name: z.string().openapi({ example: "Ghafurov Cement Yard" }),
    verified: z.boolean().openapi({ example: true }),
    rating: z.number().min(0).max(5).openapi({ format: "float", example: 4.8 }),
    reviewCount: z.number().int().openapi({ example: 126 }),
    location: LocalizedText,
    phones: z.array(z.string()).openapi({ example: ["+992 92 555 0101"] }),
    languages: z.array(Language),
    cities: z.array(City).openapi({ description: "Cities where this supplier's listings appear." }),
    joinedAt: DateOnly,
  })
  .openapi("Supplier");

export const WholesaleTier = z
  .object({
    minQty: z.number().int().min(1).openapi({ example: 100, description: "Minimum quantity to unlock this tier." }),
    pricePerUnit: Money.positive().openapi({ example: 72 }),
  })
  .openapi("WholesaleTier");

export const Deal = z
  .object({
    campaignId: Id("cmp-1"),
    kind: z.enum(["percent", "fixedPrice"]).openapi({ description: "`percent`: a percent off; `fixedPrice`: a sale price." }),
    percent: z.number().int().nullable().openapi({ example: 15 }),
    salePrice: Money.nullable().openapi({ description: "For `fixedPrice`: the price per unit while the deal runs." }),
    endsOn: DateOnly.openapi({ description: "The deal's last day (Tajikistan time), included." }),
    title: LocalizedText,
  })
  .openapi("Deal", {
    description: "A supplier campaign that applies to the product today. Wholesale tiers still apply: a buyer pays the lower of the tier and the sale price.",
  });

export const Product = z
  .object({
    id: Id("p-1"),
    name: LocalizedText,
    supplierId: Id("sup-1"),
    price: Money.openapi({ example: 78, description: "Retail price per unit." }),
    unit: LocalizedText.openapi({ description: "The selling unit's name." }),
    subgroupId: z.string().nullable().openapi({ example: "cements" }),
    unitId: z.string().nullable().openapi({ example: "bag" }),
    subgroupPath: z.array(CatalogNodeRef).openapi({ description: "Where the product's subgroup sits in the catalog; empty without a subgroup." }),
    specs: z.array(SpecDisplay).openapi({ description: "The specs its page shows, by family." }),
    image: z
      .string()
      .nullable()
      .openapi({
        format: "uri",
        description: "The supplier's chosen image (served by media-api) or image link; null shows a placeholder icon.",
      }),
    imageCaption: LocalizedText.nullable().openapi({
      description: "A moderator-approved caption for the image; use it as alt text. null when there is none.",
    }),
    stock: z.number().int().openapi({ example: 2400 }),
    attributes: LocalizedText,
    wholesaleTiers: z.array(WholesaleTier),
    deal: Deal.nullable(),
    dealPrice: Money.nullable().openapi({
      example: 66.3,
      description: "One unit's price with the deal; null when there is no deal or it doesn't lower the price. Use `POST /cart/price` for a quantity.",
    }),
  })
  .openapi("Product");

export const SupplierProduct = Product.extend({
  active: z.boolean().openapi({ description: "Hidden from the catalog when false." }),
  incomplete: z.boolean().openapi({ description: "Required specs are missing: it can't be listed until they are filled in." }),
  classNote: z.string().nullable().openapi({ description: "What the product is, in a catch-all subgroup." }),
  catalogNotice: z.string().nullable().openapi({ description: "A note from the catalog team; cleared when its specs are saved." }),
}).openapi("SupplierProduct");

/** Which supplier a staff member acts for; required only for staff of two or more suppliers. */
const ActingSupplierId = z.string().min(1).optional().openapi({
  description:
    "The supplier to act for. Needed when you are staff of two or more suppliers (422 `SUPPLIER_REQUIRED` without it); must be one of yours (403 `NOT_STAFF_OF_SUPPLIER`).",
  example: "sup-1",
});

export const ActingSupplierQuery = z.object({ supplierId: ActingSupplierId });

const SpecSuggestion = z
  .object({ label: Id("material"), text: z.string().max(100).openapi({ example: "Titanium" }) })
  .openapi("SpecSuggestion");

const ProductCatalogFields = {
  subgroupId: z.string().min(1).optional().openapi({ example: "cements", description: "Required when creating (422 `SUBGROUP_REQUIRED`)." }),
  unitId: z.string().min(1).optional().openapi({ example: "bag", description: "Required when creating (422 `UNIT_REQUIRED`)." }),
  specs: z
    .record(z.string(), z.unknown())
    .optional()
    .openapi({ description: "Label key to value; wrong ones answer 422 `INVALID_SPECS` with `details.problems`. On update, replaces all specs." }),
  suggestions: z.array(SpecSuggestion).max(20).optional(),
  classNote: z.string().max(200).nullable().optional().openapi({ description: "What the product is; required in a catch-all subgroup (422 `CLASS_NOTE_REQUIRED`)." }),
};

export const ProductInput = z
  .object({
    supplierId: ActingSupplierId,
    ...ProductCatalogFields,
    name: LocalizedText,
    attributes: LocalizedText,
    price: Money.positive().openapi({ example: 78 }),
    stock: z.number().int().min(0).openapi({ example: 2400 }),
    image: z.url().nullable().optional(),
    wholesaleTiers: z
      .array(WholesaleTier)
      .default([])
      .refine((tiers) => new Set(tiers.map((t) => t.minQty)).size === tiers.length, "Duplicate minQty in wholesaleTiers"),
    active: z.boolean().default(true).openapi({ description: "An incomplete product is saved unlisted either way." }),
  })
  .openapi("CreateProductRequest");

export const UpdateProductInput = ProductInput.omit({ supplierId: true })
  .partial()
  .extend({
    // Re-declared without the default, so an edit that leaves the tiers out keeps them.
    wholesaleTiers: z
      .array(WholesaleTier)
      .refine((tiers) => new Set(tiers.map((t) => t.minQty)).size === tiers.length, "Duplicate minQty in wholesaleTiers")
      .optional()
      .openapi({ description: "Replaces all tiers when sent." }),
    active: z
      .boolean()
      .optional()
      .openapi({ description: "Hide the product from the catalog; listing an incomplete one answers 422 `INCOMPLETE`." }),
  })
  .openapi("UpdateProductRequest");

export const RFQItem = z
  .object({
    productId: z.string().openapi({ example: "p-1", description: "Empty for an item that isn't in the catalog (`custom`)." }),
    productName: LocalizedText,
    unit: LocalizedText,
    quantity: z.number().openapi({ format: "float", example: 500 }),
    custom: z.boolean().openapi({
      example: false,
      description: "True when the buyer typed the item because it isn't in the catalog; its name and unit read the same in every language.",
    }),
    description: z.string().nullable().openapi({ description: "What the buyer added about an item that isn't in the catalog." }),
  })
  .openapi("RFQItem");

export const Quote = z
  .object({
    id: Id("q-1"),
    supplierId: Id("sup-1"),
    total: Money.openapi({ example: 34000 }),
    deliveryDays: z.number().int().openapi({ example: 2 }),
    note: LocalizedText,
    createdAt: DateTime,
    available: z.boolean().openapi({
      example: true,
      description: "False when the supplier no longer serves the request's city; such a quote can't be awarded.",
    }),
  })
  .openapi("Quote");

export const RFQStatus = z.enum(["open", "quoted", "awarded"]).openapi("RFQStatus");

export const RFQ = z
  .object({
    id: Id("rfq-1"),
    items: z.array(RFQItem),
    city: City,
    deliveryLocation: z.string().openapi({ example: "Site X, Ghafurov district" }),
    neededBy: DateOnly,
    status: RFQStatus,
    quotes: z.array(Quote),
    createdAt: DateTime,
    awardedQuoteId: z.string().nullable(),
  })
  .openapi("RFQ");

export const CreateRFQRequest = z
  .object({
    items: z
      .array(
        z
          .object({
            productId: Id("p-1").optional(),
            name: z.string().trim().min(1).max(200).optional().openapi({ example: "OSB-3 board" }),
            unit: z.string().trim().min(1).max(30).optional().openapi({ example: "sheet" }),
            description: z.string().trim().max(1000).optional().openapi({ example: "12 mm, moisture resistant" }),
            quantity: z.number().min(1).openapi({ format: "float", example: 500 }),
          })
          .refine(
            (item) =>
              item.productId
                ? item.name === undefined && item.unit === undefined && item.description === undefined
                : item.name !== undefined && item.unit !== undefined,
            "Give either productId, or name and unit for an item that isn't in the catalog.",
          )
          .openapi({ description: "A catalog product (`productId`), or anything else by `name` and `unit`, with an optional `description`." }),
      )
      .min(1),
    city: City,
    deliveryLocation: z.string().trim().min(1).openapi({ example: "Site X, Ghafurov district" }),
    neededBy: z.iso.date().openapi({ example: "2026-11-25" }),
  })
  .openapi("CreateRFQRequest");

export const CreateQuoteRequest = z
  .object({
    supplierId: ActingSupplierId,
    total: Money.positive().openapi({ example: 34000 }),
    deliveryDays: z.number().int().min(0).openapi({ example: 2 }),
    note: LocalizedText,
  })
  .openapi("CreateQuoteRequest");

export const AwardQuoteRequest = z.object({ quoteId: Id("q-1") }).openapi("AwardQuoteRequest");

export const OrderLine = z
  .object({
    productId: z.string(),
    productName: LocalizedText,
    unit: LocalizedText,
    quantity: z.number().openapi({ format: "float" }),
    unitPrice: Money.openapi({ description: "Server-calculated at order creation." }),
    regularUnitPrice: Money.openapi({ description: "The price before any deal: the retail price or the wholesale tier the quantity reached." }),
    campaignId: z.string().nullable().openapi({ description: "The campaign whose deal lowered `unitPrice`." }),
  })
  .openapi("OrderLine");

export const PaymentMethod = z.enum(["cod", "bank_transfer"]).openapi("PaymentMethod");

export const OrderStatus = z
  .enum(["placed", "confirmed", "out_for_delivery", "delivered", "confirmed_receipt", "cancelled"])
  .openapi("OrderStatus", {
    description:
      "Lifecycle: placed -> confirmed -> out_for_delivery -> delivered -> confirmed_receipt. Only the last transition is buyer-initiated. cancelled: ended before the buyer accepted a delivery price.",
  });

export const DeliveryWay = z.enum(["supplier", "supplier_priced", "pickup", "buyer_driver"]).openapi("DeliveryWay", {
  description: "Who brings the order: the supplier at their cost, the supplier for a price the buyer accepts first (`supplier_priced`), or nobody (the buyer picks it up). `buyer_driver` is on old orders only.",
});
export const OwnDriver = z.object({ name: z.string(), phone: z.string(), vehicle: z.string(), plate: z.string() }).openapi("OwnDriver");
export const OrderPickup = z.object({ address: z.string(), note: z.string().nullable(), readyAt: DateTime.nullable().openapi({ description: "When the supplier said it is ready." }) }).openapi("OrderPickup");

/** Suppliers of one question; a cart rarely has more than a few. */
const MAX_SUPPLIERS = 50;
export const DeliveryWaysQuery = z.object({
  supplierIds: z
    .string()
    .transform((v) => v.split(",").filter(Boolean))
    .pipe(z.array(z.string()).max(MAX_SUPPLIERS))
    .openapi({ type: "string", description: `Suppliers, separated by commas; ${MAX_SUPPLIERS} at most.` }),
  city: City,
});
export const SupplierWays = z
  .object({
    supplierId: z.string(),
    ways: z.array(DeliveryWay.exclude(["buyer_driver"])).openapi({ description: "One of `supplier` (costs the buyer nothing) and `supplier_priced`, then `pickup` where there is an address." }),
    pickup: z.union([z.object({ address: z.string(), note: z.string().nullable() }), z.null()]),
    prices: z
      .array(z.object({ size: z.object({ id: z.string(), name: LocalizedText, maxKg: z.number().int() }), price: Money }))
      .openapi({ description: "With `supplier_priced`: what delivery usually costs in the city, by vehicle, smallest first. Only a guide." }),
  })
  .openapi("SupplierWays");

export const Order = z
  .object({
    id: Id("A7X2"),
    supplierId: Id("sup-3"),
    lines: z.array(OrderLine),
    total: Money.openapi({ example: 750, description: "The products." }),
    ...orderTermsSchema,
    paymentMethod: PaymentMethod,
    status: OrderStatus,
    city: City,
    way: DeliveryWay,
    deliveryAddress: z.string().openapi({ example: "12 Lenin Street, Khujand", description: "Empty when the buyer picks it up." }),
    pickup: z.union([OrderPickup, z.null()]),
    ownDriver: z.union([OwnDriver, z.null()]).openapi({ description: "The supplier's own driver bringing it." }),
    createdAt: DateTime,
    hasReview: z.boolean().openapi({ example: false }),
    hasDelivery: z.boolean().openapi({ description: "A driver from the old load board brings it: delivery-api has the details." }),
  })
  .openapi("Order");

export const CreateOrderRequest = z
  .object({
    lines: z
      .array(
        z.object({
          productId: Id("p-7"),
          quantity: z.number().min(1).openapi({ format: "float", example: 60 }),
        }),
      )
      .min(1),
    paymentMethod: PaymentMethod,
    city: City,
    way: DeliveryWay.default("supplier"),
    deliveryAddress: z.string().trim().default("").openapi({ example: "12 Lenin Street, Khujand", description: "Needed unless `way` is `pickup`." }),
    expectedTotal: Money.optional().openapi({
      example: 9180,
      description: "The total the buyer was shown (from `POST /cart/price`). When it no longer matches, the order is refused with 409 `PRICES_CHANGED` and the new prices in `details`.",
    }),
  })
  .openapi("CreateOrderRequest");

const CartLineInput = z.object({
  productId: Id("p-7"),
  quantity: z.number().min(1).openapi({ format: "float", example: 150 }),
});

export const CartPriceRequest = z
  .object({ lines: z.array(CartLineInput).min(1).max(200) })
  .openapi("CartPriceRequest");

export const CartPricingLine = z
  .object({
    productId: z.string(),
    quantity: z.number().openapi({ format: "float" }),
    regularUnitPrice: Money.openapi({ description: "The retail price or the wholesale tier the quantity reaches." }),
    unitPrice: Money.openapi({ description: "What the buyer pays per unit, with the deal." }),
    campaignId: z.string().nullable(),
  })
  .openapi("CartPricingLine");

export const CartPricing = z
  .object({
    suppliers: z.array(
      z.object({
        supplierId: z.string(),
        lines: z.array(CartPricingLine),
        total: Money.openapi({ description: "What an order of these lines costs now: send it as `expectedTotal`." }),
        saved: Money.openapi({ description: "What the deals take off." }),
      }),
    ),
    unavailable: z.array(z.string()).openapi({ description: "Products that can't be bought now (gone, hidden or their supplier suspended)." }),
  })
  .openapi("CartPricing");

export const CampaignPage = z
  .object({
    id: z.string(),
    title: LocalizedText,
    kind: z.enum(["percent", "fixedPrice"]),
    percent: z.number().int().nullable(),
    startsOn: DateOnly,
    endsOn: DateOnly.openapi({ description: "The last day, included." }),
    supplier: z.object({ id: z.string(), name: z.string() }),
    products: z.array(Product).openapi({ description: "Listed products in the buyer's city (when `city` is sent)." }),
  })
  .openapi("CampaignPage");

export const UpdateOrderStatusRequest = z
  .object({ status: OrderStatus })
  .openapi("UpdateOrderStatusRequest");

export const Review = z
  .object({
    id: Id("rev-1"),
    supplierId: Id("sup-1"),
    author: z.string().openapi({ example: "A. Rahimov" }),
    rating: z.number().int().min(1).max(5).openapi({ example: 5 }),
    comment: z.string().openapi({ example: "Delivered on time, good price." }),
    createdAt: DateTime,
  })
  .openapi("Review");

export const SubmitReviewRequest = z
  .object({
    supplierId: z.string().min(1),
    orderId: z.string().nullable().optional().openapi({
      description: "If provided, links the review to an order and enforces one review per order.",
    }),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(1),
  })
  .openapi("SubmitReviewRequest");

export const User = z
  .object({
    id: z.string(),
    phone: Phone,
    role: z.enum(["buyer", "admin"]).openapi({ description: "`admin` is a moderator. Everyone can buy." }),
    name: z.string().nullable(),
    language: Language,
    supplierIds: z
      .array(z.string())
      .openapi({ description: "Suppliers the user is staff of, oldest first. Staff can also buy as themselves." }),
  })
  .openapi("User");

export const UpdateMeRequest = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    language: Language.optional(),
  })
  .openapi("UpdateMeRequest");

export const AuthToken = z
  .object({
    token: z.string().openapi({ description: "JWT" }),
    tokenType: z.literal("Bearer"),
    expiresAt: DateTime,
    user: User,
  })
  .openapi("AuthToken");

export const OtpRequest = z.object({ phone: Phone }).openapi("OtpRequest");

export const OtpRequestResult = z
  .object({
    sent: z.boolean().openapi({ example: true }),
    expiresIn: z.number().int().openapi({ example: 300, description: "Seconds" }),
  })
  .openapi("OtpRequestResult");

export const OtpVerify = z
  .object({
    phone: Phone,
    code: z.string().regex(/^\d{6}$/).openapi({ example: "123456" }),
    app: z.enum(["buyer", "supplier", "admin"]).default("buyer").openapi({
      description:
        "The app logging in. `buyer` (web or mobile) creates the account on first login. `supplier` needs a supplier link and `admin` needs a moderator; otherwise 403 and no account is created.",
    }),
  })
  .openapi("OtpVerifyRequest");

// Path and query parameters

export const ProductParams = z.object({ productId: Id("p-1") });
export const SupplierParams = z.object({ supplierId: Id("sup-1") });
export const RfqParams = z.object({ rfqId: Id("rfq-1") });
export const OrderParams = z.object({ orderId: Id("A7X2") });

export const LanguageHeader = z.object({
  "accept-language": z
    .string()
    .optional()
    .openapi({ description: "Preferred language for platform-provided strings (en, ru, tj).", example: "ru" }),
});

export type LocalizedTextValue = z.infer<typeof LocalizedText>;

// --- Sponsored spots -----------------------------------------------------------------------------

export const SponsoredCampaign = z
  .object({
    bookingId: z.string().openapi({ description: "Report views and clicks with it." }),
    campaign: z.object({
      id: z.string(),
      title: LocalizedText,
      kind: z.enum(["percent", "fixedPrice"]),
      percent: z.number().int().nullable(),
      endsOn: DateOnly,
      supplier: z.object({ id: z.string(), name: z.string() }),
    }),
  })
  .openapi("SponsoredCampaign", { description: "A sponsored campaign slide or banner: always label it \"Sponsored\"." });

export const SponsoredHome = z
  .object({
    carousel: z.array(SponsoredCampaign).openapi({ description: "After the site's own slide." }),
    deals: z
      .array(z.object({ bookingId: z.string().nullable().openapi({ description: "Set for sponsored places: label them." }), product: Product }))
      .openapi({ description: "\"Deals this week\": sponsored products first, then other deals, soonest-ending first; at most 8." }),
  })
  .openapi("SponsoredHome");

export const SponsoredCatalog = z
  .object({
    banners: z.array(SponsoredCampaign),
    pinned: z
      .array(z.object({ bookingId: z.string(), productId: z.string() }))
      .openapi({ description: "Products to move to the top of the list, labelled, when the list has them; others aren't shown." }),
  })
  .openapi("SponsoredCatalog");

export const SponsoredQuery = z.object({ city: City });
export const SponsoredNodeParams = z.object({ nodeId: z.string().min(1).openapi({ example: "building" }) });
export const SponsoredBookingParams = z.object({ bookingId: z.string().min(1).openapi({ example: "bk-1" }) });
export const SponsoredViewsRequest = z
  .object({ bookingIds: z.array(z.string().min(1)).min(1).max(20).openapi({ description: "The sponsored bookings a page showed." }) })
  .openapi("SponsoredViewsRequest");

