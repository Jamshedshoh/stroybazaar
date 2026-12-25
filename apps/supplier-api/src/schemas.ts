import { City as CityEnum } from "@stroybazaar/db";
import { z } from "@stroybazaar/server";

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
      email: z.string().nullable().openapi({ description: "Set once the user adds email sign-in (on auth-api)." }),
      name: z.string().nullable(),
      language: Language,
    }),
    // Built from the unregistered shape: .nullable() on the registered schema would make the shared component nullable.
    supplier: supplierProfileShape.nullable().openapi({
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

export const Category = z
  .object({
    id: z.string().openapi({ example: "cement" }),
    name: LocalizedText,
    icon: z.string().openapi({ example: "layers" }),
  })
  .openapi("Category");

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

export const Product = z
  .object({
    id: Id("p-1"),
    name: LocalizedText,
    categoryId: z.string().nullable().openapi({ example: "cement", description: "Deprecated: the old flat category; products now have a product type." }),
    price: Money.openapi({
      example: 78,
      description: "Retail price per unit.",
    }),
    unit: LocalizedText,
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

export const CreateProductRequest = z
  .object({
    categoryId: z.string().min(1).openapi({ example: "cement" }),
    name: LocalizedText,
    unit: LocalizedText,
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
      .openapi({ description: "Set to false to save without listing it yet." }),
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
    active: z.boolean().optional(),
  })
  .openapi("UpdateProductRequest");

export const RFQItem = z
  .object({
    productId: Id("p-1"),
    productName: LocalizedText,
    unit: LocalizedText,
    quantity: z.number().openapi({ format: "float", example: 500 }),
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
  ])
  .openapi("OrderStatus", {
    description:
      "Lifecycle: placed -> confirmed -> out_for_delivery -> delivered -> confirmed_receipt. Only the last step is the buyer's.",
  });

export const Order = z
  .object({
    id: Id("A7X2"),
    lines: z.array(OrderLine),
    total: Money.openapi({ example: 750 }),
    paymentMethod: z.enum(["cod", "bank_transfer"]).openapi("PaymentMethod"),
    status: OrderStatus,
    nextStatus: z
      .enum(["confirmed", "out_for_delivery", "delivered"])
      .nullable()
      .openapi({
        description: "The status you can move this order to next, if any.",
      }),
    city: City,
    deliveryAddress: z
      .string()
      .openapi({ example: "12 Lenin Street, Khujand" }),
    createdAt: DateTime,
    receiptConfirmedAt: DateTime.nullable(),
  })
  .openapi("Order");

export const UpdateOrderStatusRequest = z
  .object({ status: z.enum(["confirmed", "out_for_delivery", "delivered"]) })
  .openapi("UpdateOrderStatusRequest");

// Path and query parameters

export const ProductParams = z.object({ productId: Id("p-1") });
export const RfqParams = z.object({ rfqId: Id("rfq-1") });
export const OrderParams = z.object({ orderId: Id("A7X2") });
