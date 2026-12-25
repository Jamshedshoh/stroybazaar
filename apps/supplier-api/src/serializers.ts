import type { OrderStatus, Prisma } from "@stroybazaar/db";
import { findMediaByIds, mediaFileUrl, type MediaDoc } from "@stroybazaar/media-store";
import { specsOf, type z } from "@stroybazaar/server";
import type * as S from "./schemas";

type Out<T extends z.ZodType> = z.input<T>;
type Localized = z.input<typeof S.LocalizedText>;

const text = (value: Prisma.JsonValue) => value as Localized;
const num = (value: Prisma.Decimal | number) => Number(value);
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);

/** The one step a supplier may move an order. `confirmed_receipt` belongs to the buyer. */
export const NEXT_STATUS: Partial<Record<OrderStatus, "confirmed" | "out_for_delivery" | "delivered">> = {
  placed: "confirmed",
  confirmed: "out_for_delivery",
  out_for_delivery: "delivered",
};

export function serializeSupplier(supplier: Prisma.SupplierGetPayload<object>): Out<typeof S.SupplierProfile> {
  return {
    id: supplier.id,
    name: supplier.name,
    status: supplier.status,
    rating: Math.round(supplier.rating * 10) / 10,
    reviewCount: supplier.reviewCount,
    location: text(supplier.location),
    phones: supplier.phones,
    languages: supplier.languages,
    cities: supplier.cities,
    joinedAt: dateOnly(supplier.createdAt),
  };
}

export function serializeCategory(category: Prisma.CategoryGetPayload<object>): Out<typeof S.Category> {
  return { id: category.id, name: text(category.name), icon: category.icon };
}

export const productInclude = {
  wholesaleTiers: { orderBy: { minQty: "asc" } },
} satisfies Prisma.ProductInclude;

/**
 * Adds each product's media-api image (stored in MongoDB) as `media`. If MongoDB can't be reached,
 * products are shown with their image link instead of failing.
 */
export async function withMedia<T extends { mediaId: string | null }>(products: T[]): Promise<(T & { media: MediaDoc | null })[]> {
  let media = new Map<string, MediaDoc>();
  try {
    media = await findMediaByIds(products.map((p) => p.mediaId));
  } catch (error) {
    console.error("media lookup failed", error);
  }
  return products.map((p) => ({ ...p, media: (p.mediaId && media.get(p.mediaId)) || null }));
}

export async function withMediaOne<T extends { mediaId: string | null }>(product: T) {
  const [withImage] = await withMedia([product]);
  return withImage!;
}


export function serializeProduct(
  product: Prisma.ProductGetPayload<{ include: typeof productInclude }> & { media: MediaDoc | null },
): Out<typeof S.Product> {
  return {
    id: product.id,
    name: text(product.name),
    categoryId: product.categoryId,
    price: num(product.price),
    unit: text(product.unit),
    productTypeId: product.productTypeId,
    unitId: product.unitId,
    specs: specsOf(product.specs),
    incomplete: product.incomplete,
    typeNote: product.typeNote,
    catalogNotice: product.catalogNotice,
    image: product.imageUrl,
    media: product.media && {
      id: product.media._id.toHexString(),
      kind: product.media.kind,
      url: mediaFileUrl(product.media._id),
      caption: product.media.caption,
      textStatus: product.media.textStatus,
    },
    stock: product.stock,
    attributes: text(product.attributes),
    wholesaleTiers: product.wholesaleTiers.map((tier) => ({
      minQty: tier.minQty,
      pricePerUnit: num(tier.pricePerUnit),
    })),
    active: product.active,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

export const rfqInclude = {
  items: { include: { product: true } },
  quotes: true,
} satisfies Prisma.RfqInclude;

/** Only this supplier's own quote is exposed; other suppliers' quotes show up as a count. */
export function serializeRfq(
  rfq: Prisma.RfqGetPayload<{ include: typeof rfqInclude }>,
  supplierId: string,
): Out<typeof S.RFQ> {
  const mine = rfq.quotes.find((quote) => quote.supplierId === supplierId);
  return {
    id: rfq.id,
    items: rfq.items.map((item) => ({
      productId: item.productId,
      productName: text(item.product.name),
      unit: text(item.product.unit),
      quantity: num(item.quantity),
    })),
    city: rfq.city,
    deliveryLocation: rfq.deliveryLocation,
    neededBy: dateOnly(rfq.neededBy),
    status: rfq.status,
    quoteCount: rfq.quotes.length,
    myQuote: mine
      ? {
          id: mine.id,
          total: num(mine.total),
          deliveryDays: mine.deliveryDays,
          note: text(mine.note),
          createdAt: mine.createdAt.toISOString(),
        }
      : null,
    awardedToMe: mine !== undefined && rfq.awardedQuoteId === mine.id,
    createdAt: rfq.createdAt.toISOString(),
  };
}

export const orderInclude = {
  lines: { include: { product: true } },
} satisfies Prisma.OrderInclude;

export function serializeOrder(order: Prisma.OrderGetPayload<{ include: typeof orderInclude }>): Out<typeof S.Order> {
  return {
    id: order.id,
    lines: order.lines.map((line) => ({
      productId: line.productId,
      productName: text(line.product.name),
      unit: text(line.product.unit),
      quantity: num(line.quantity),
      unitPrice: num(line.unitPrice),
    })),
    total: num(order.total),
    paymentMethod: order.paymentMethod,
    status: order.status,
    nextStatus: NEXT_STATUS[order.status] ?? null,
    city: order.city,
    deliveryAddress: order.deliveryAddress,
    createdAt: order.createdAt.toISOString(),
    receiptConfirmedAt: order.receiptConfirmedAt?.toISOString() ?? null,
  };
}
