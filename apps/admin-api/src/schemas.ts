import { City as CityEnum, OrderEventKind } from "@stroybazaar/db";
import { BOOKING_STATES, CAMPAIGN_STATES, FEATURE_KEYS, FEATURE_MODES, SPOT_PLACEMENTS, z, orderTermsSchema } from "@stroybazaar/server";
import { COUNTRY_IDS, HELP_AUDIENCES, TELEGRAM_LINK } from "@stroybazaar/shared";

const DateTime = z.string().openapi({ format: "date-time" });
const Money = z.number().openapi({ format: "float", description: "Amount in TJS (Somoni)." });

export const Language = z.enum(["en", "ru", "tj"]).openapi("Language");
export const City = z.enum(CityEnum).openapi("City", { example: "dushanbe" });
export const LocalizedText = z
  .object({ en: z.string(), ru: z.string(), tj: z.string() })
  .openapi("LocalizedText");

export const SupplierStatus = z.enum(["pending", "verified", "suspended"]).openapi("SupplierStatus");
export const UserRole = z
  .enum(["buyer", "admin"])
  .openapi("UserRole", { description: "`admin` is a moderator. Supplier staff are users with supplier memberships." });
export const OrderStatus = z
  .enum(["placed", "confirmed", "out_for_delivery", "delivered", "confirmed_receipt", "cancelled"])
  .openapi("OrderStatus");

export const Page = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const paginated = <T extends z.ZodType>(item: T, name: string) =>
  z
    .object({
      items: z.array(item),
      total: z.number().int(),
      page: z.number().int(),
      pageSize: z.number().int(),
    })
    .openapi(name);

export const AdminSupplier = z
  .object({
    id: z.string(),
    name: z.string(),
    status: SupplierStatus,
    rating: z.number(),
    reviewCount: z.number().int(),
    location: LocalizedText,
    phones: z.array(z.string()),
    languages: z.array(Language),
    cities: z.array(City),
    productCount: z.number().int(),
    createdAt: DateTime,
  })
  .openapi("AdminSupplier");
export const SupplierPage = paginated(AdminSupplier, "SupplierPage");

export const CreateSupplierRequest = z
  .object({
    name: z.string().trim().min(1),
    location: LocalizedText,
    phones: z.array(z.string().min(5)).min(1),
    languages: z.array(Language).min(1),
    cities: z
      .array(City)
      .min(1)
      .refine((cities) => new Set(cities).size === cities.length, "Each city only once.")
      .openapi({ description: "Cities where the supplier's listings appear." }),
  })
  .openapi("CreateSupplierRequest");

export const UpdateSupplierRequest = CreateSupplierRequest.partial().openapi("UpdateSupplierRequest");

export const UpdateSupplierStatusRequest = z
  .object({
    status: SupplierStatus,
  })
  .openapi("UpdateSupplierStatusRequest", {
    description: "`verified` after license check, shop visit and sample orders (business model section 8).",
  });

export const LoginApp = z
  .enum(["buyer", "supplier", "admin", "driver"])
  .openapi("LoginApp", { description: "The app a login came from: buyer site or mobile app, supplier app, admin app, or the drivers' delivery site." });

export const AdminUser = z
  .object({
    id: z.string(),
    phone: z.string(),
    name: z.string().nullable(),
    role: UserRole,
    language: Language,
    suppliers: z
      .array(z.object({ id: z.string(), name: z.string() }))
      .openapi({ description: "Suppliers the user is staff of, oldest membership first." }),
    isBuyer: z.boolean().openapi({ description: "Has logged into the buyer app, or has placed an order or RFQ." }),
    phoneVerified: z.boolean().openapi({
      description: "An SMS code has proved the phone. False for buyers who signed up while the sign-up code was off.",
    }),
    createdAt: DateTime.openapi({ description: "When the user registered." }),
    lastLoginAt: DateTime.nullable(),
    // Inline enum: `.nullable()` on the registered LoginApp would make that shared component nullable.
    lastLoginApp: z.enum(LoginApp.options).nullable().openapi({ description: "The app of the most recent login." }),
  })
  .openapi("AdminUser");
export const UserPage = paginated(AdminUser, "UserPage");

export const UserType = z.enum(["buyer", "staff", "moderator"]).openapi("UserType");
export const UserSort = z.enum(["registered", "lastLogin"]).openapi("UserSort");

export const AdminUserDetail = AdminUser.extend({
  orderCount: z.number().int(),
  rfqCount: z.number().int(),
  logins: z
    .array(z.object({ app: LoginApp, at: DateTime }))
    .openapi({ description: "Most recent first, up to 100." }),
}).openapi("AdminUserDetail");

export const AddStaffRequest = z
  .object({
    phone: z
      .string()
      .regex(/^\+[1-9]\d{7,14}$/, "Phone must be in E.164 format, e.g. +992925550101")
      .openapi({
        example: "+992925550101",
        description: "Only numbers of the countries allowed to sign in (`GET /settings/auth`): others get 403 `COUNTRY_NOT_ALLOWED`.",
      }),
    name: z.string().trim().min(1).max(100).optional().openapi({ example: "Rustam (sales)" }),
  })
  .openapi("AddStaffRequest");

export const StaffLogin = AdminUser.extend({
  staffName: z.string().nullable().openapi({ description: "What this supplier calls them; `name` is the account's own." }),
  isMaster: z.boolean().openapi({ description: "Masters add and remove the supplier's staff themselves." }),
}).openapi("StaffLogin");

export const UpdateStaffRequest = z.object({ isMaster: z.boolean() }).openapi("UpdateStaffRequest");

export const UpdateUserRequest = z
  .object({
    name: z.string().trim().min(1).nullable(),
    role: UserRole,
  })
  .partial()
  .openapi("UpdateUserRequest");

export const AdminOrder = z
  .object({
    id: z.string(),
    buyerId: z.string(),
    buyerPhone: z.string(),
    supplierId: z.string(),
    supplierName: z.string(),
    total: Money.openapi({ description: "The products." }),
    ...orderTermsSchema,
    paymentMethod: z.enum(["cod", "bank_transfer"]),
    status: OrderStatus,
    city: City,
    way: z.enum(["supplier", "supplier_priced", "pickup", "buyer_driver"]).openapi("DeliveryWay", { description: "Who brings the order: the supplier at their cost, the supplier for a price the buyer accepts first (`supplier_priced`), or nobody (the buyer picks it up). `buyer_driver` is on old orders only." }),
    deliveryAddress: z.string().openapi({ description: "For `pickup`: where the buyer picks it up." }),
    lineCount: z.number().int(),
    createdAt: DateTime,
    receiptConfirmedAt: DateTime.nullable(),
  })
  .openapi("AdminOrder");
export const AdminOrderDetail = AdminOrder.extend({
  buyerName: z.string().nullable(),
  lines: z.array(z.object({ productName: LocalizedText, unit: LocalizedText, quantity: z.number(), unitPrice: Money })),
  ownDriver: z.union([z.object({ name: z.string(), phone: z.string(), vehicle: z.string(), plate: z.string() }), z.null()]).openapi({ description: "The supplier's own driver." }),
  driverPickup: z.union([z.object({ address: z.string(), note: z.string().nullable() }), z.null()]),
  loadId: z.string().nullable().openapi({ description: "Its newest load from the old load board, in delivery-api." }),
  events: z
    .array(
      z.object({
        kind: z.enum(OrderEventKind),
        at: DateTime,
        actorName: z.string().nullable().openapi({ description: "Null: StroyBazaar itself." }),
        amount: Money.nullable(),
        note: z.string().nullable(),
      }),
    )
    .openapi({ description: "What happened to its delivery, oldest first." }),
}).openapi("AdminOrderDetail");
export const OrderPage = paginated(AdminOrder, "OrderPage");

export const RfqStatus = z.enum(["open", "quoted", "awarded"]).openapi("RfqStatus");
export const AdminRfq = z
  .object({
    id: z.string(),
    buyerId: z.string(),
    buyerPhone: z.string(),
    buyerName: z.string().nullable(),
    city: City,
    deliveryLocation: z.string(),
    neededBy: z.string().openapi({ format: "date" }),
    status: RfqStatus,
    createdAt: DateTime,
    items: z.array(
      z.object({
        productId: z.string().openapi({ description: "Empty for an item that isn't in the catalog (`custom`)." }),
        name: LocalizedText,
        unit: LocalizedText,
        quantity: z.number(),
        custom: z.boolean().openapi({ description: "The buyer typed it because it isn't in the catalog." }),
        description: z.string().nullable(),
      }),
    ),
    quotes: z.array(
      z.object({
        id: z.string(),
        supplierId: z.string(),
        supplierName: z.string(),
        total: Money,
        deliveryDays: z.number().int(),
        awarded: z.boolean().openapi({ description: "The quote the buyer accepted." }),
      }),
    ),
  })
  .openapi("AdminRfq");
export const RfqPage = paginated(AdminRfq, "RfqPage");

export const Stats = z
  .object({
    activeSuppliers: z.number().int().openapi({ description: "Verified suppliers." }),
    pendingSuppliers: z.number().int(),
    rfqsPosted: z.number().int(),
    averageQuoteResponseHours: z
      .number()
      .nullable()
      .openapi({ description: "Mean time from RFQ creation to each quote." }),
    ordersCompleted: z.number().int().openapi({ description: "Orders with receipt confirmed in the app." }),
    confirmedInAppShare: z
      .number()
      .nullable()
      .openapi({ description: "Share of delivered-or-later orders that the buyer confirmed in the app (0-1)." }),
    repeatBuyerRate: z
      .number()
      .nullable()
      .openapi({ description: "Share of buyers with more than one order (0-1)." }),
  })
  .openapi("Stats", { description: "Metrics from business model section 10." });

export const SupplierParams = z.object({ supplierId: z.string().min(1) });
export const UserParams = z.object({ userId: z.string().min(1) });
export const StaffParams = z.object({ supplierId: z.string().min(1), userId: z.string().min(1) });

export const AuthSettings = z
  .object({
    signUpCode: z.boolean().openapi({
      description: "New buyers prove the phone with an SMS code. While on, accounts that never did get a code once at their next sign-in.",
    }),
    signInCode: z.boolean().openapi({ description: "Every phone sign-in needs an SMS code after the password." }),
    countries: z.array(z.enum(COUNTRY_IDS)).openapi({
      example: ["tj", "uz"],
      description:
        "Countries (ids from packages/shared countries.ts) whose numbers can sign up, sign in and be added as staff. Tajikistan always; turning one off signs its people out until it is back on.",
    }),
    updatedAt: DateTime.nullable(),
    updatedBy: z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }).nullable(),
    unverifiedUsers: z.number().int().openapi({ description: "Accounts whose phone no SMS code has proved." }),
  })
  .openapi("AuthSettings");

export const UpdateAuthSettings = z
  .object({
    signUpCode: z.boolean(),
    signInCode: z.boolean(),
    countries: z.array(z.enum(COUNTRY_IDS)).optional().openapi({
      description: "Left out: kept. Tajikistan is always kept, and a list without the saving admin's own country gets 409 `OWN_COUNTRY`.",
    }),
  })
  .openapi("UpdateAuthSettings");

const ShowEmptyBranches = z.boolean().openapi({
  description:
    "On: buyers see every category, group and subgroup, empty ones with a count of 0. Off: branches with nothing listed in the buyer's city are hidden. Admin-hidden nodes are hidden either way.",
});

export const CatalogSettings = z
  .object({
    showEmptyBranches: ShowEmptyBranches,
    updatedAt: DateTime.nullable(),
    updatedBy: z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }).nullable(),
  })
  .openapi("CatalogSettings");

export const UpdateCatalogSettings = z.object({ showEmptyBranches: ShowEmptyBranches }).openapi("UpdateCatalogSettings");

export const FeatureKey = z.enum(FEATURE_KEYS).openapi("FeatureKey", {
  description:
    "A supplier capability: `campaigns` (the Campaigns menu; every deal kind needs it), `deal.percent`, `deal.fixedPrice`, `spots` (the Spots menu: booking sponsored places).",
});
export const FeatureMode = z.enum(FEATURE_MODES).openapi("FeatureMode", {
  description: "`off`; `chosen`: the suppliers listed, unless suspended; `all`: every verified supplier.",
});
const UpdatedBy = z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }).nullable();

export const PromotionSettings = z
  .object({
    flags: z.array(
      z.object({
        key: FeatureKey,
        mode: FeatureMode,
        suppliers: z.array(z.object({ id: z.string(), name: z.string(), status: SupplierStatus })).openapi({
          description: "The chosen suppliers (used in `chosen` mode; kept while another mode is set).",
        }),
        updatedAt: DateTime.nullable(),
      }),
    ),
    maxDiscountPercent: z.number().int().openapi({ example: 50, description: "No campaign may cut a price by more than this." }),
    updatedAt: DateTime.nullable(),
    updatedBy: UpdatedBy,
  })
  .openapi("PromotionSettings");

export const UpdatePromotionSettings = z
  .object({
    flags: z
      .array(z.object({ key: FeatureKey, mode: FeatureMode, supplierIds: z.array(z.string().min(1)).max(500) }))
      .refine((flags) => new Set(flags.map((f) => f.key)).size === flags.length, "Each key only once.")
      .openapi({ description: "The keys to change; keys left out keep their setting." }),
    maxDiscountPercent: z.number().int().min(1).max(90).optional().openapi({ description: "Left out: stays as it is." }),
  })
  .openapi("UpdatePromotionSettings");

const Day = z.string().openapi({ format: "date", example: "2026-12-26", description: "A day in Tajikistan time." });
export const CampaignState = z.enum(CAMPAIGN_STATES).openapi("CampaignState", {
  description:
    "`scheduled`; `running`; `paused`: its feature is switched off for the supplier; `ended`; `cancelled`.",
});

export const AdminCampaign = z
  .object({
    id: z.string(),
    supplier: z.object({ id: z.string(), name: z.string() }),
    title: LocalizedText,
    kind: z.enum(["percent", "fixedPrice"]),
    percent: z.number().int().nullable(),
    startsOn: Day,
    endsOn: Day.openapi({ description: "The last day, included." }),
    state: CampaignState,
    createdAt: DateTime,
    products: z.array(
      z.object({ productId: z.string(), name: LocalizedText, price: Money, salePrice: Money.nullable() }),
    ),
  })
  .openapi("AdminCampaign");

export const CampaignQuery = z.object({
  status: CampaignState.optional().openapi({ description: "Only campaigns in this state." }),
  supplierId: z.string().optional(),
});
export const CampaignParams = z.object({ campaignId: z.string().min(1) });

// --- Sponsored spots -----------------------------------------------------------------------------

export const SpotPlacement = z.enum(SPOT_PLACEMENTS).openapi("SpotPlacement", {
  description:
    "`homeCarousel` (a campaign, top of the home page), `homeDeals` (a product, first in \"Deals this week\"), `categoryBanner` (a campaign, under a category's title), `categoryPinned` (a product, first in a category's lists).",
});
const SpotPrice = z
  .number()
  .min(0)
  .max(10_000_000)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, "At most 2 decimals.")
  .openapi({ format: "float", description: "TJS, per city booked." });

export const Spot = z
  .object({
    id: z.string(),
    placement: SpotPlacement,
    category: z.object({ id: z.string(), name: LocalizedText }).nullable().openapi({ description: "For category placements." }),
    places: z.number().int().openapi({ description: "Places in each city on each day." }),
    priceDay: Money,
    priceWeek: Money,
    priceMonth: Money,
    active: z.boolean(),
  })
  .openapi("Spot");

export const CreateSpotRequest = z
  .object({
    placement: SpotPlacement,
    categoryId: z.string().min(1).optional().openapi({ description: "A category's id; required for category placements, refused for home ones.", example: "building" }),
    places: z.number().int().min(1).max(20),
    priceDay: SpotPrice,
    priceWeek: SpotPrice,
    priceMonth: SpotPrice,
    active: z.boolean().optional(),
  })
  .openapi("CreateSpotRequest");

export const UpdateSpotRequest = z
  .object({
    places: z.number().int().min(1).max(20).optional().openapi({ description: "Lowering it keeps existing bookings; new ones need a free place." }),
    priceDay: SpotPrice.optional(),
    priceWeek: SpotPrice.optional(),
    priceMonth: SpotPrice.optional(),
    active: z.boolean().optional().openapi({ description: "Off: its bookings stop showing and keep their dates." }),
  })
  .openapi("UpdateSpotRequest");

export const SpotParams = z.object({ spotId: z.string().min(1).openapi({ example: "spot-1" }) });

const DayParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "A date as YYYY-MM-DD.")
  .openapi({ format: "date", example: "2026-12-26", description: "A day in Tajikistan time." });

export const TimelineQuery = z.object({
  city: City.optional().openapi({ description: "Default Dushanbe." }),
  from: DayParam.optional().openapi({ description: "The first day; default today." }),
  days: z.coerce.number().int().min(1).max(92).default(30),
});

export const Timeline = z
  .object({
    city: City,
    days: z.array(Day),
    rows: z.array(z.object({ spot: Spot, taken: z.array(z.number().int()).openapi({ description: "Places taken on each of `days`, in `city`." }) })),
  })
  .openapi("Timeline", { description: "Every spot, home placements first, with the places taken per day in one city." });

export const BookingCellQuery = z.object({ city: City, day: DayParam });

export const BookingUnit = z.enum(["day", "week", "month"]).openapi("BookingUnit");
export const BookingState = z.enum(BOOKING_STATES).openapi("BookingState");

export const AdminBooking = z
  .object({
    id: z.string(),
    spotId: z.string(),
    supplier: z.object({ id: z.string(), name: z.string() }),
    cities: z.array(City),
    unit: BookingUnit,
    count: z.number().int(),
    startsOn: Day,
    endsOn: Day.openapi({ description: "The last day, included." }),
    price: Money.openapi({ description: "What it costs at the prices when booked." }),
    state: BookingState,
    refundIfCancelled: z.number().openapi({ description: "Somoni that go back to the supplier when it is cancelled now; 0 when it was free or is over." }),
    cancelReason: z.string().nullable(),
    shows: z
      .discriminatedUnion("kind", [
        z.object({ kind: z.literal("campaign"), id: z.string(), title: LocalizedText }),
        z.object({ kind: z.literal("product"), id: z.string(), name: LocalizedText }),
      ])
      .nullable()
      .openapi({ description: "The campaign or product it shows; null once it's deleted." }),
    createdAt: DateTime,
  })
  .openapi("AdminBooking");

export const CancelBookingRequest = z
  .object({ reason: z.string().trim().min(1).max(500).openapi({ description: "Shown to the supplier.", example: "The banner's campaign was misleading." }) })
  .openapi("CancelBookingRequest");

export const BookingParams = z.object({ bookingId: z.string().min(1).openapi({ example: "bk-1" }) });

// ---- Help pages ------------------------------------------------------------------------------

export const HelpAudience = z.enum(HELP_AUDIENCES).openapi("HelpAudience", { description: "The buyer apps or the supplier apps." });

/** Text in all three languages, each filled in (spaces alone don't count). */
const HelpText = (max: number) =>
  z.object({ en: z.string().trim().min(1).max(max), ru: z.string().trim().min(1).max(max), tj: z.string().trim().min(1).max(max) });

export const AdminFaqEntry = z
  .object({
    id: z.string(),
    question: LocalizedText,
    answer: LocalizedText.openapi({ description: "Plain text; a blank line separates paragraphs." }),
    position: z.number().int(),
    visible: z.boolean(),
  })
  .openapi("AdminFaqEntry");

export const AdminFaqSection = z
  .object({
    id: z.string(),
    audience: HelpAudience,
    title: LocalizedText,
    position: z.number().int(),
    visible: z.boolean(),
    entries: z.array(AdminFaqEntry).openapi({ description: "In order, hidden ones included." }),
  })
  .openapi("AdminFaqSection");

export const AdminFaqSections = z.object({ sections: z.array(AdminFaqSection) }).openapi("AdminFaqSections");

export const HelpAudienceQuery = z.object({ audience: HelpAudience });
export const FaqSectionParams = z.object({ sectionId: z.string().min(1) });
export const FaqEntryParams = z.object({ entryId: z.string().min(1) });

export const CreateFaqSection = z.object({ audience: HelpAudience, title: HelpText(120) }).openapi("CreateFaqSection");
export const UpdateFaqSection = z
  .object({ title: HelpText(120).optional(), visible: z.boolean().optional() })
  .openapi("UpdateFaqSection");
export const CreateFaqEntry = z.object({ question: HelpText(300), answer: HelpText(4000) }).openapi("CreateFaqEntry");
export const UpdateFaqEntry = z
  .object({ question: HelpText(300).optional(), answer: HelpText(4000).optional(), visible: z.boolean().optional() })
  .openapi("UpdateFaqEntry");
export const MoveRequest = z
  .object({ direction: z.enum(["up", "down"]) })
  .openapi("MoveRequest", { description: "At the top or the bottom already, nothing changes." });

/** An https://t.me/… link, trimmed; empty or null means none. */
const TelegramLink = z
  .string()
  .trim()
  .max(200)
  .refine((link) => link === "" || TELEGRAM_LINK.test(link), "Use a Telegram link: https://t.me/…")
  .nullable()
  .openapi({ example: "https://t.me/stroybazaar" });

export const UpdateHelpLinks = z
  .object({
    newsUrl: TelegramLink.openapi({ description: "The news channel, on every Help page." }),
    buyerGroupUrl: TelegramLink.openapi({ description: "The buyers' group, in the buyer apps." }),
    supplierGroupUrl: TelegramLink.openapi({ description: "The suppliers' group, in the supplier apps only." }),
    supportUrl: TelegramLink.openapi({ description: "The support account, for private matters, on every Help page." }),
  })
  .openapi("UpdateHelpLinks");

export const HelpLinks = z
  .object({
    newsUrl: z.string().nullable(),
    buyerGroupUrl: z.string().nullable(),
    supplierGroupUrl: z.string().nullable(),
    supportUrl: z.string().nullable(),
    updatedAt: DateTime.nullable(),
    updatedBy: z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }).nullable(),
  })
  .openapi("HelpLinks");
