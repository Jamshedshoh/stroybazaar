import { City as CityEnum } from "@stroybazaar/db";
import { BOOKING_STATES, CAMPAIGN_STATES, FEATURE_KEYS, MAX_BOOKING_DAYS, SPOT_PLACEMENTS, z, orderTermsSchema } from "@stroybazaar/server";

// Shared component names (LocalizedText, Product, RFQ, Order, ...) match apps/api so the shapes
// suppliers see here are the ones buyers see there.

const DateTime = z
  .string()
  .openapi({ format: "date-time", example: "2026-11-17T09:30:00.000Z" });
const DateOnly = z.string().openapi({ format: "date", example: "2026-11-25" });
const Money = z
  .number()
  .openapi({ format: "float", description: "Amount in TJS (Somoni)." });
const Id = (example: string) => z.string().min(1).openapi({ example });

export const Language = z.enum(["en", "ru", "tj"]).openapi("Language");

export const City = z.enum(CityEnum).openapi("City", { example: "dushanbe" });

export const LocalizedText = z
  .object({ en: z.string(), ru: z.string(), tj: z.string() })
  .openapi("LocalizedText");

export const SupplierStatus = z
  .enum(["pending", "verified", "suspended"])
  .openapi("SupplierStatus", {
    description:
      "Only `verified` suppliers can send quotes. `suspended` suppliers are hidden from the catalog.",
  });

const supplierProfileShape = z.object({
  id: Id("sup-1"),
  name: z.string().openapi({ example: "Ghafurov Cement Yard" }),
  status: SupplierStatus,
  rating: z.number().min(0).max(5).openapi({ format: "float", example: 4.8 }),
  reviewCount: z.number().int().openapi({ example: 126 }),
  location: LocalizedText,
  phones: z.array(z.string()).openapi({ example: ["+992 92 555 0101"] }),
  languages: z.array(Language),
  cities: z.array(City).openapi({ description: "Cities where your listings appear and whose quote requests you see." }),
  joinedAt: DateOnly,
});

export const SupplierProfile = supplierProfileShape.openapi("SupplierProfile");

export const UpdateCitiesRequest = z
  .object({
    cities: z
      .array(City)
      .min(1)
      .refine((cities) => new Set(cities).size === cities.length, "Each city only once.")
      .openapi({ example: ["khujand", "istaravshan"] }),
  })
  .openapi("UpdateCitiesRequest");

export const Me = z
  .object({
    user: z.object({
      id: z.string(),
      phone: z.string(),
      name: z.string().nullable(),
      language: Language,
    }),
    // Built from the unregistered shape: .nullable() on the registered schema would make the shared component nullable.
    supplier: supplierProfileShape
      .extend({
        features: z.array(z.enum(FEATURE_KEYS)).openapi({
          description:
            "What the StroyBazaar team switched on for this supplier: `campaigns` (the Campaigns menu), the deal kinds it may create (`deal.percent`, `deal.fixedPrice`), and `spots` (booking sponsored spots).",
        }),
        hasOpenCampaigns: z.boolean().openapi({
          description:
            "Whether the supplier has campaigns not over yet. They lock their products' prices even when campaigns are switched off, so show the Campaigns menu while this is true: the supplier can still cancel or end them.",
        }),
        hasOpenBookings: z.boolean().openapi({
          description: "Whether the supplier has spot bookings not cancelled or over. Show the Spots menu while this is true, even with `spots` off: the supplier can still see and cancel them.",
        }),
        isMaster: z.boolean().openapi({ description: "Whether you manage this supplier's staff (`/staff`)." }),
      })
      .nullable()
      .openapi({
      description:
        "The supplier this request works as; null for staff of several suppliers who sent no `X-Supplier-Id`.",
    }),
    suppliers: z
      .array(
        z.object({ id: z.string(), name: z.string(), status: SupplierStatus }),
      )
      .openapi({
        description:
          "Every supplier the user is staff of, oldest membership first.",
      }),
  })
  .openapi("Me");

// Staff ------------------------------------------------------------------------------------------

export const StaffParams = z.object({ userId: z.string().min(1) });

export const StaffMember = z
  .object({
    userId: z.string(),
    phone: z.string(),
    name: z.string().nullable().openapi({ description: "What they are called here, not their account's own name." }),
    isMaster: z.boolean().openapi({ description: "Masters add and remove staff." }),
    isYou: z.boolean(),
    unconfirmed: z.boolean().openapi({ description: "Someone registered this number without proving it by code: make sure the account is really your colleague's." }),
    addedAt: z.string().datetime(),
  })
  .openapi("StaffMember");

export const NewStaffMember = z
  .object({
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/, "Phone must be in E.164 format, e.g. +992925550101").openapi({ example: "+992925550101" }),
    name: z.string().trim().min(1).max(100).openapi({ example: "Rustam (sales)" }),
  })
  .openapi("NewStaffMember");

export const StaffMemberUpdate = z.object({ isMaster: z.boolean() }).openapi("StaffMemberUpdate");

export const Dashboard = z
  .object({
    products: z.object({
      active: z.number().int(),
      hidden: z.number().int(),
      outOfStock: z
        .number()
        .int()
        .openapi({ description: "Active products with zero stock." }),
    }),
    rfqs: z.object({
      awaitingQuote: z
        .number()
        .int()
        .openapi({ description: "Open requests you have not quoted on yet." }),
      quoted: z
        .number()
        .int()
        .openapi({
          description: "Requests you quoted on that are still undecided.",
        }),
      won: z
        .number()
        .int()
        .openapi({
          description: "Requests where the buyer accepted your quote.",
        }),
    }),
    orders: z.object({
      toHandle: z
        .number()
        .int()
        .openapi({ description: "Placed, accepted or out for delivery." }),
      awaitingReceipt: z
        .number()
        .int()
        .openapi({
          description: "Delivered, waiting for the buyer to confirm.",
        }),
      completed: z.number().int(),
    }),
    revenue: z.object({
      last30Days: Money.openapi({
        description: "Total of orders the buyer confirmed in the last 30 days.",
      }),
      allTime: Money,
    }),
  })
  .openapi("Dashboard");

export const WholesaleTier = z
  .object({
    minQty: z
      .number()
      .int()
      .min(1)
      .openapi({
        example: 100,
        description: "Minimum quantity to unlock this tier.",
      }),
    pricePerUnit: Money.positive().openapi({ example: 72 }),
  })
  .openapi("WholesaleTier");

export const ProductMedia = z
  .object({
    id: z.string(),
    kind: z.enum(["library", "upload"]),
    url: z.string().openapi({ format: "uri" }),
    caption: LocalizedText.nullable(),
    textStatus: z.enum(["pending", "approved", "rejected"]).openapi({
      description: "Buyers see the caption once approved.",
    }),
  })
  .openapi("ProductMedia", { description: "An image from the media library or your uploads (media-api)." });

// ---- Product catalog -------------------------------------------------------------------------

export const CatalogNodeRef = z.object({ id: Id("cements"), name: LocalizedText }).openapi("CatalogNodeRef");

export const SupplierCatalogNode = z
  .object({
    id: Id("cement"),
    name: LocalizedText,
    level: z.enum(["category", "group", "subgroup"]).openapi({ description: "A subgroup is picked; a category or group is opened." }),
    fallback: z.boolean().openapi({ description: "The category's catch-all subgroup (\"Other …\"): it needs a `classNote`." }),
  })
  .openapi("SupplierCatalogNode");

export const SubgroupMatch = z
  .object({
    id: Id("cements"),
    name: LocalizedText,
    path: z.array(CatalogNodeRef).openapi({ description: "Category first, ending with the subgroup; pass-through levels are left out." }),
    fallback: z.boolean().openapi({ description: "The category's catch-all subgroup (\"Other …\"): it needs a `classNote`." }),
  })
  .openapi("SubgroupMatch");

export const SupplierSubgroupField = z
  .object({
    key: Id("material"),
    name: LocalizedText,
    description: LocalizedText.nullable(),
    family: z.enum(["P1", "P2", "P3", "P4", "P5", "P6"]),
    fieldType: z.enum(["single", "multi", "number", "boolean", "text"]),
    unit: z.string().nullable().openapi({ example: "mm", description: "For numbers." }),
    requirement: z.enum(["required", "conditional", "recommended", "optional"]),
    condition: z
      .object({ label: z.string(), value: z.string() })
      .nullable()
      .openapi({ description: "For a conditional label: it is required when this label has this value." }),
    values: z
      .array(z.object({ key: Id("steel"), name: LocalizedText, status: z.enum(["approved", "pending"]) }))
      .openapi({ description: "The choices: approved values, then your own suggestions waiting for review." }),
    allowSuggestions: z.boolean().openapi({ description: "Whether you may suggest a value that isn't listed." }),
    filter: z.boolean().openapi({ description: "Buyers filter by it." }),
    shownOnPage: z.boolean(),
    sortOrder: z.number().int(),
  })
  .openapi("SupplierSubgroupField");

export const SupplierSubgroup = SubgroupMatch.extend({
  labels: z.array(SupplierSubgroupField).openapi({ description: "The fields, in the order the form shows them." }),
}).openapi("SupplierSubgroup");

export const SellUnit = z
  .object({ id: Id("bag"), name: LocalizedText, aliases: z.array(z.string()).openapi({ example: ["bag", "мешок"] }) })
  .openapi("SellUnit");

export const SpecValue = z.union([z.string(), z.array(z.string()), z.number(), z.boolean()]).openapi("SpecValue");
export const SpecProblem = z
  .object({ label: z.string(), code: z.enum(["UNKNOWN_LABEL", "WRONG_TYPE", "UNKNOWN_VALUE", "TOO_LONG"]) })
  .openapi("SpecProblem", { description: "In `details.problems` of a 422 `INVALID_SPECS`." });

export const Product = z
  .object({
    id: Id("p-1"),
    name: LocalizedText,
    price: Money.openapi({
      example: 78,
      description: "Retail price per unit.",
    }),
    unit: LocalizedText.openapi({ description: "The selling unit's name." }),
    subgroupId: z.string().nullable().openapi({ example: "cements", description: "null for older products listed before the catalog." }),
    unitId: z.string().nullable().openapi({ example: "bag" }),
    specs: z.record(z.string(), SpecValue).openapi({ description: "Label key to value key(s), number, yes/no or text." }),
    incomplete: z.boolean().openapi({ description: "Required specs are missing: it can't be listed until they are filled in." }),
    classNote: z.string().nullable().openapi({ description: "What the product is, in a catch-all subgroup." }),
    catalogNotice: z
      .string()
      .nullable()
      .openapi({ description: "A note from the catalog team about this product's specs; cleared when you save its specs." }),
    image: z.string().nullable().openapi({ format: "uri", description: "A link to an image elsewhere. `media` is shown instead when set." }),
    media: ProductMedia.nullable(),
    stock: z.number().int().openapi({ example: 2400 }),
    attributes: LocalizedText,
    wholesaleTiers: z.array(WholesaleTier),
    active: z
      .boolean()
      .openapi({ description: "Hidden from the catalog when false." }),
    createdAt: DateTime,
    updatedAt: DateTime,
  })
  .openapi("Product");

const Suggestion = z
  .object({
    label: Id("material"),
    text: z.string().max(100).openapi({ example: "Titanium", description: "A value that isn't in the list, for a label that allows suggestions." }),
  })
  .openapi("SpecSuggestion");

/** The catalog fields of a product write; shared by create and update. */
export const ProductCatalogFields = {
  subgroupId: z
    .string()
    .min(1)
    .optional()
    .openapi({
      example: "cements",
      description:
        "Required when creating (422 `SUBGROUP_REQUIRED`). Changing it without sending specs keeps the values the new subgroup also uses and drops the rest.",
    }),
  unitId: z.string().min(1).optional().openapi({ example: "bag", description: "Required when creating (422 `UNIT_REQUIRED`); see `GET /units`." }),
  specs: z
    .record(z.string(), z.unknown())
    .optional()
    .openapi({
      description:
        "Label key to value: a value key (or a list of them), a number (\"12,5\" is read as 12.5), true/false or text. Empty values are dropped; wrong ones answer 422 `INVALID_SPECS` with `details.problems`. On update, replaces all specs.",
      example: { grade: "m400", weight: 50 },
    }),
  suggestions: z
    .array(Suggestion)
    .max(20)
    .optional()
    .openapi({ description: "Each becomes a value waiting for review (or the listed value with that name) and is put in `specs`." }),
  classNote: z.string().max(200).nullable().optional().openapi({ description: "What the product is; required in a catch-all subgroup (422 `CLASS_NOTE_REQUIRED`)." }),
};

export const CreateProductRequest = z
  .object({
    ...ProductCatalogFields,
    name: LocalizedText,
    attributes: LocalizedText,
    price: Money.positive().openapi({ example: 78 }),
    stock: z.number().int().min(0).openapi({ example: 2400 }),
    image: z.url().nullable().optional(),
    mediaId: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .openapi({ description: "A library image or one of your uploads, from media-api. null removes it." }),
    wholesaleTiers: z
      .array(WholesaleTier)
      .default([])
      .refine(
        (tiers) => new Set(tiers.map((t) => t.minQty)).size === tiers.length,
        "Duplicate minQty in wholesaleTiers",
      ),
    active: z
      .boolean()
      .default(true)
      .openapi({ description: "Set to false to save without listing it yet. An incomplete product is saved unlisted either way." }),
  })
  .openapi("CreateProductRequest");

export const UpdateProductRequest = CreateProductRequest.partial()
  .extend({
    // Re-declared without defaults so omitted fields stay unchanged.
    wholesaleTiers: CreateProductRequest.shape.wholesaleTiers
      .unwrap()
      .optional()
      .openapi({
        description: "Replaces all tiers when sent.",
      }),
    active: z
      .boolean()
      .optional()
      .openapi({ description: "Listing an incomplete product answers 422 `INCOMPLETE` with `details.missing`." }),
  })
  .openapi("UpdateProductRequest", {
    description:
      "Send only the fields to change. A body without subgroupId, unitId, specs, suggestions or classNote runs no catalog checks; one with them is checked against the stored values it doesn't send.",
  });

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
    total: Money.openapi({ example: 34000 }),
    deliveryDays: z.number().int().openapi({ example: 2 }),
    note: LocalizedText,
    createdAt: DateTime,
  })
  .openapi("Quote");

export const RFQStatus = z
  .enum(["open", "quoted", "awarded"])
  .openapi("RFQStatus");

export const RFQ = z
  .object({
    id: Id("rfq-1"),
    items: z.array(RFQItem),
    city: City,
    deliveryLocation: z
      .string()
      .openapi({ example: "Site X, Ghafurov district" }),
    neededBy: DateOnly,
    status: RFQStatus,
    quoteCount: z
      .number()
      .int()
      .openapi({
        description:
          "Quotes from all suppliers, so you can see the competition.",
      }),
    myQuote: Quote.nullable(),
    awardedToMe: z.boolean(),
    createdAt: DateTime,
  })
  .openapi("RFQ");

export const RfqFilter = z
  .enum(["open", "quoted", "won", "lost"])
  .openapi("RfqFilter", {
    description:
      "`open`: not yet quoted by you and still open. `quoted`: you quoted, buyer has not decided. `won` / `lost`: buyer decided.",
  });

export const CreateQuoteRequest = z
  .object({
    total: Money.positive().openapi({ example: 34000 }),
    deliveryDays: z.number().int().min(0).openapi({ example: 2 }),
    note: LocalizedText,
  })
  .openapi("CreateQuoteRequest");

export const OrderLine = z
  .object({
    productId: z.string(),
    productName: LocalizedText,
    unit: LocalizedText,
    quantity: z.number().openapi({ format: "float" }),
    unitPrice: Money,
  })
  .openapi("OrderLine");

export const OrderStatus = z
  .enum([
    "placed",
    "confirmed",
    "out_for_delivery",
    "delivered",
    "confirmed_receipt",
    "cancelled",
  ])
  .openapi("OrderStatus", {
    description:
      "Lifecycle: placed -> confirmed -> out_for_delivery -> delivered -> confirmed_receipt. Only the last step is the buyer's. cancelled: ended before the buyer accepted a delivery price.",
  });

export const DeliveryWay = z.enum(["supplier", "supplier_priced", "pickup", "buyer_driver"]).openapi("DeliveryWay", {
  description: "Who brings the order: you at your cost, you for a price the buyer accepts first (`supplier_priced`), or nobody (the buyer picks it up). `buyer_driver` is on old orders only.",
});
export const OwnDriver = z.object({ name: z.string(), phone: z.string(), vehicle: z.string(), plate: z.string() }).openapi("OwnDriver");
export const OrderPickup = z.object({ address: z.string(), note: z.string().nullable(), readyAt: DateTime.nullable() }).openapi("OrderPickup");

export const Order = z
  .object({
    id: Id("A7X2"),
    lines: z.array(OrderLine),
    total: Money.openapi({ example: 750, description: "The products." }),
    ...orderTermsSchema,
    paymentMethod: z.enum(["cod", "bank_transfer"]).openapi("PaymentMethod"),
    status: OrderStatus,
    nextStatus: z
      .enum(["confirmed", "out_for_delivery", "delivered"])
      .nullable()
      .openapi({
        description: "The status you can move this order to next, if any. None while a driver from the load board has it.",
      }),
    city: City,
    way: DeliveryWay,
    deliveryAddress: z
      .string()
      .openapi({ example: "12 Lenin Street, Khujand", description: "Empty when the buyer picks it up." }),
    pickup: z.union([OrderPickup, z.null()]),
    ownDriver: z.union([OwnDriver, z.null()]).openapi({ description: "Your own driver bringing it." }),
    ownDriverId: z.string().nullable().openapi({ description: "That driver in your list, while they are in it." }),
    driverPickup: z.union([z.object({ address: z.string(), note: z.string().nullable() }), z.null()]).openapi({ description: "Where your driver collects it." }),
    canNameDriver: z.boolean().openapi({ description: "Accepted, with any delivery price accepted, and not collected yet." }),
    canTakeOver: z.boolean().openapi({ description: "Whether you can offer to deliver it yourself instead." }),
    createdAt: DateTime,
    receiptConfirmedAt: DateTime.nullable(),
    hasDelivery: z.boolean().openapi({ description: "A driver from the old load board brings it: delivery-api has the details." }),
  })
  .openapi("Order");

export const UpdateOrderStatusRequest = z
  .object({ status: z.enum(["confirmed", "out_for_delivery", "delivered"]) })
  .openapi("UpdateOrderStatusRequest");

// Path and query parameters

export const ProductParams = z.object({ productId: Id("p-1") });
export const RfqParams = z.object({ rfqId: Id("rfq-1") });
export const OrderParams = z.object({ orderId: Id("A7X2") });

const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "A date as YYYY-MM-DD.")
  .openapi({ format: "date", example: "2026-12-26", description: "A day in Tajikistan time." });

export const CampaignKind = z.enum(["percent", "fixedPrice"]).openapi("CampaignKind", {
  description: "`percent`: one percent off every product; `fixedPrice`: a sale price per product.",
});
export const CampaignState = z.enum(CAMPAIGN_STATES).openapi("CampaignState", {
  description:
    "`scheduled`: starts later; `running`: prices apply now; `paused`: switched off by the team, prices don't apply; `ended`; `cancelled`.",
});

export const Campaign = z
  .object({
    id: Id("cmp-1"),
    title: LocalizedText,
    kind: CampaignKind,
    percent: z.number().int().nullable().openapi({ example: 15, description: "For `percent` campaigns." }),
    startsOn: Day,
    endsOn: Day.openapi({ description: "The last day, included." }),
    state: CampaignState,
    createdAt: DateTime,
    products: z.array(
      z.object({
        productId: z.string(),
        name: LocalizedText,
        price: Money.openapi({ description: "The product's regular retail price now." }),
        salePrice: Money.nullable().openapi({ description: "For `fixedPrice` campaigns." }),
      }),
    ),
  })
  .openapi("Campaign");

export const CreateCampaignRequest = z
  .object({
    title: LocalizedText.refine((t) => [t.en, t.ru, t.tj].some((v) => v.trim()), "Give the campaign a title.").refine(
      (t) => [t.en, t.ru, t.tj].every((v) => v.length <= 120),
      "At most 120 characters.",
    ),
    kind: CampaignKind,
    percent: z.number().int().optional().openapi({ description: "For `percent`: 1 to the team's limit (422 `BAD_PERCENT`)." }),
    startsOn: Day.openapi({ description: "Today or later (422 `BAD_DATES`)." }),
    endsOn: Day.openapi({ description: "On or after `startsOn`; at most 90 days in all (422 `TOO_LONG`)." }),
    products: z
      .array(
        z.object({
          productId: z.string().min(1),
          salePrice: Money.optional().openapi({
            description: "For `fixedPrice`: below the retail price, within the team's discount limit (422 `BAD_SALE_PRICE`).",
          }),
        }),
      )
      .min(1)
      .max(200)
      .refine((ps) => new Set(ps.map((p) => p.productId)).size === ps.length, "Each product only once."),
  })
  .openapi("CreateCampaignRequest");

// --- Sponsored spots -----------------------------------------------------------------------------

export const SpotPlacement = z.enum(SPOT_PLACEMENTS).openapi("SpotPlacement", {
  description:
    "`homeCarousel` (a campaign, top of the home page), `homeDeals` (a product, first in \"Deals this week\"), `categoryBanner` (a campaign, under a category's title), `categoryPinned` (a product, first in a category's lists).",
});
export const BookingUnit = z.enum(["day", "week", "month"]).openapi("BookingUnit", { description: "A day, a week (7 days) or a month (30 days)." });
export const BookingState = z.enum(BOOKING_STATES).openapi("BookingState", {
  description: "`waiting`: its places are held until `payBy`, for the payment; `unpaid`: not paid in time, its places were given up; `scheduled`: starts later; `running`: shows now (when it can); `ended`; `cancelled` (see `cancelReason` when the team cancelled it).",
});

const SpotFields = {
  id: Id("spot-1"),
  placement: SpotPlacement,
  category: z.object({ id: z.string(), name: LocalizedText }).nullable().openapi({ description: "For category placements: it also shows on the category's groups and subgroups." }),
  places: z.number().int().openapi({ description: "Places in each city on each day." }),
  priceDay: Money.openapi({ description: "Per city." }),
  priceWeek: Money.openapi({ description: "Per city." }),
  priceMonth: Money.openapi({ description: "Per city." }),
  active: z.boolean(),
};
const BookingSpot = z.object(SpotFields).openapi("BookingSpot");

export const SupplierSpot = z
  .object({
    ...SpotFields,
    next30: z
      .object({ full: z.number().int(), partly: z.number().int() })
      .openapi({ description: "Of the 30 days from tomorrow: days with no free place, and days with some taken, in the fullest of your cities." }),
  })
  .openapi("SupplierSpot");

export const SpotDay = z
  .object({
    day: Day,
    taken: z.number().int().openapi({ description: "Places taken, in the fullest of the cities asked about." }),
    places: z.number().int(),
    mine: z.boolean().openapi({ description: "You hold a place that day in one of those cities." }),
  })
  .openapi("SpotDay");

export const SpotChoices = z
  .object({
    campaigns: z.array(z.object({ id: z.string(), title: LocalizedText, kind: CampaignKind, percent: z.number().int().nullable(), startsOn: Day, endsOn: Day })),
    products: z.array(z.object({ id: z.string(), name: LocalizedText })),
  })
  .openapi("SpotChoices", { description: "What a booking of the spot on those days may show: campaigns for the carousel and banners, products for the deals row and first places." });

export const SpotAvailabilityQuery = z.object({
  cities: z
    .string()
    .transform((v) => v.split(",").filter(Boolean))
    .pipe(z.array(City).min(1).max(9))
    .openapi({ type: "string", example: "dushanbe,khujand", description: "Comma-separated cities." }),
  from: Day,
  to: Day.openapi({ description: "At most 92 days after `from`." }),
});
export const SpotChoicesQuery = z.object({ startsOn: Day, endsOn: Day });

const BookingShows = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("campaign"), id: z.string(), title: LocalizedText }),
    z.object({ kind: z.literal("product"), id: z.string(), name: LocalizedText }),
  ])
  .nullable()
  .openapi("BookingShows", { description: "The campaign or product the booking shows; null once it's deleted." });

export const SupplierBooking = z
  .object({
    id: Id("bk-1"),
    spot: BookingSpot,
    cities: z.array(City),
    unit: BookingUnit,
    count: z.number().int(),
    startsOn: Day,
    endsOn: Day.openapi({ description: "The last day, included." }),
    price: Money.openapi({ description: "What it costs at the prices when booked. Nothing is owed when `payBy` is null: it was booked for free." }),
    state: BookingState,
    payBy: DateTime.nullable().openapi({ description: "Until when its places are held for the payment; null for a free booking." }),
    paid: z.boolean(),
    cancelReason: z.string().nullable().openapi({ description: "Why the StroyBazaar team cancelled it." }),
    shows: BookingShows,
    results: z
      .object({
        views: z.number().int(),
        clicks: z.number().int(),
        orders: z.number().int().openapi({ description: "Orders of these products in the booked cities while the spot ran (not only orders the spot brought)." }),
      })
      .openapi({ description: "Counted per day; views count each time a page with it was shown." }),
    createdAt: DateTime,
  })
  .openapi("SupplierBooking");

export const CreateBookingRequest = z
  .object({
    spotId: z.string().min(1),
    cities: z
      .array(City)
      .min(1)
      .max(9)
      .refine((c) => new Set(c).size === c.length, "Each city once.")
      .openapi({ description: "Cities you deliver to (422 `BAD_CITY`)." }),
    unit: BookingUnit,
    count: z.number().int().min(1).max(MAX_BOOKING_DAYS).openapi({ description: `How many units; at most ${MAX_BOOKING_DAYS} days in all (422 \`TOO_LONG\`).` }),
    startsOn: Day.openapi({ description: "From tomorrow up to 90 days ahead (422 `BAD_START`)." }),
    campaignId: z.string().min(1).optional().openapi({ description: "For the carousel and banners: a campaign of yours whose dates cover the booking (422 `BAD_CHOICE`)." }),
    productId: z.string().min(1).optional().openapi({ description: "For the deals row (a product in such a campaign) and first places (a listed product in the category)." }),
  })
  .openapi("CreateBookingRequest");

export const SpotParams = z.object({ spotId: Id("spot-1") });
export const BookingParams = z.object({ bookingId: Id("bk-1") });

