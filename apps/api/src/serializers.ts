import type { CatalogNode, Prisma } from "@stroybazaar/db";
import { findMediaByIds, mediaFileUrl, type MediaDoc } from "@stroybazaar/media-store";
import {
  activeDeals,
  catalogDisplay,
  tajikToday,
  unitNameInclude,
  unitNameOf,
  type AuthUser,
  type ActiveDeal,
  type CatalogDisplay,
  type NodeCard,
  type z,
} from "@stroybazaar/server";
import { parseIcon } from "@stroybazaar/shared";
import { dealUnitPrice, type PricedLine } from "./pricing";
import type * as S from "./schemas";

type Out<T extends z.ZodType> = z.input<T>;
type Localized = z.input<typeof S.LocalizedText>;

const text = (value: Prisma.JsonValue) => value as Localized;
const num = (value: Prisma.Decimal | number) => Number(value);
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);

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


type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

type Displayed = { media: MediaDoc | null; catalog: CatalogDisplay; deal: ActiveDeal | null };

/** Products with what their pages show: the image (`media`), the place in the catalog with specs (`catalog`), and today's deal. */
export async function forDisplay<T extends ProductRow>(products: T[]): Promise<(T & Displayed)[]> {
  const [withImages, catalog, deals] = await Promise.all([
    withMedia(products),
    catalogDisplay(products),
    activeDeals(products.map((p) => p.id), tajikToday()),
  ]);
  return withImages.map((p, i) => ({ ...p, catalog: catalog[i]!, deal: deals.get(p.id) ?? null }));
}

export async function forDisplayOne<T extends ProductRow>(product: T) {
  const [shown] = await forDisplay([product]);
  return shown!;
}

/** A stored icon (a built-in name or media:<id>) as clients draw it. */
export function serializeIcon(icon: string | null): Out<typeof S.CatalogIcon> | null {
  const parsed = parseIcon(icon);
  if (!parsed) return null;
  return parsed.kind === "builtin" ? { kind: "builtin", name: parsed.name } : { kind: "image", url: mediaFileUrl(parsed.id) };
}

export const serializeNodeRef = (node: Pick<CatalogNode, "id" | "name">): Out<typeof S.CatalogNodeRef> => ({
  id: node.id,
  name: text(node.name),
});

export function serializeNodeCard({ node, count, icon }: NodeCard): Out<typeof S.CatalogNodeCard> {
  return { id: node.id, level: node.level, name: text(node.name), icon: serializeIcon(icon), count, linkToId: node.linkToId };
}

export function serializePricedLine(line: PricedLine): Out<typeof S.CartPricingLine> {
  return {
    productId: line.productId,
    quantity: line.quantity,
    regularUnitPrice: num(line.regularUnitPrice),
    unitPrice: num(line.unitPrice),
    campaignId: line.campaignId,
  };
}

export function serializeDeal(deal: ActiveDeal): Out<typeof S.Deal> {
  return {
    campaignId: deal.campaignId,
    kind: deal.kind,
    percent: deal.percent,
    salePrice: deal.salePrice ? num(deal.salePrice) : null,
    endsOn: deal.endsOn,
    title: text(deal.title),
  };
}

export function serializeProduct(product: ProductRow & Displayed): Out<typeof S.Product> {
  const dealPrice = product.deal ? dealUnitPrice(product.price, product.deal) : null;
  return {
    id: product.id,
    name: text(product.name),
    supplierId: product.supplierId,
    price: num(product.price),
    unit: text(product.catalog.unitName ?? unitNameOf({ sellUnit: null, legacyUnit: product.legacyUnit })),
    subgroupId: product.subgroupId,
    unitId: product.unitId,
    subgroupPath: product.catalog.path.map(serializeNodeRef),
    specs: product.catalog.specs.map((spec) => ({
      ...spec,
      name: text(spec.name),
      family: spec.family as Out<typeof S.LabelFamily>,
      values: spec.values?.map((v) => ({ key: v.key, name: text(v.name) })),
    })),
    // A media-api image wins over a link; its caption shows once a moderator approved it.
    image: product.media ? mediaFileUrl(product.media._id) : product.imageUrl,
    imageCaption: product.media?.textStatus === "approved" ? product.media.caption : null,
    stock: product.stock,
    attributes: text(product.attributes),
    wholesaleTiers: product.wholesaleTiers.map((tier) => ({
      minQty: tier.minQty,
      pricePerUnit: num(tier.pricePerUnit),
    })),
    deal: product.deal ? serializeDeal(product.deal) : null,
    dealPrice: dealPrice && dealPrice.lessThan(product.price) ? num(dealPrice) : null,
  };
}

export function serializeSupplier(supplier: Prisma.SupplierGetPayload<object>): Out<typeof S.Supplier> {
  return {
    id: supplier.id,
    name: supplier.name,
    verified: supplier.status === "verified",
    rating: Math.round(supplier.rating * 10) / 10,
    reviewCount: supplier.reviewCount,
    location: text(supplier.location),
    phones: supplier.phones,
    languages: supplier.languages,
    cities: supplier.cities,
    joinedAt: dateOnly(supplier.createdAt),
  };
}

export const quoteInclude = { supplier: { select: { cities: true } } } satisfies Prisma.QuoteInclude;
export type QuoteWithSupplier = Prisma.QuoteGetPayload<{ include: typeof quoteInclude }>;

/** `city` is the request's city: a quote from a supplier who left it is no longer available. */
export function serializeQuote(quote: QuoteWithSupplier, city: Prisma.RfqGetPayload<object>["city"]): Out<typeof S.Quote> {
  return {
    id: quote.id,
    supplierId: quote.supplierId,
    total: num(quote.total),
    deliveryDays: quote.deliveryDays,
    note: text(quote.note),
    createdAt: quote.createdAt.toISOString(),
    available: quote.supplier.cities.includes(city),
  };
}

export const rfqInclude = {
  items: { include: { product: { include: unitNameInclude } } },
  quotes: { orderBy: { total: "asc" }, include: quoteInclude },
} satisfies Prisma.RfqInclude;

export type RfqWithRelations = Prisma.RfqGetPayload<{ include: typeof rfqInclude }>;

export function serializeRfq(rfq: RfqWithRelations, quotes = rfq.quotes): Out<typeof S.RFQ> {
  return {
    id: rfq.id,
    items: rfq.items.map((item) => ({
      productId: item.productId,
      productName: text(item.product.name),
      unit: text(unitNameOf(item.product)),
      quantity: num(item.quantity),
    })),
    deliveryLocation: rfq.deliveryLocation,
    neededBy: dateOnly(rfq.neededBy),
    status: rfq.status,
    city: rfq.city,
    quotes: quotes.map((quote) => serializeQuote(quote, rfq.city)),
    createdAt: rfq.createdAt.toISOString(),
    awardedQuoteId: rfq.awardedQuoteId,
  };
}

export const orderInclude = {
  supplier: { select: { status: true } },
  lines: { include: { product: { include: unitNameInclude } } },
  review: { select: { id: true } },
} satisfies Prisma.OrderInclude;

export function serializeOrder(
  order: Prisma.OrderGetPayload<{ include: typeof orderInclude }>,
  user: AuthUser,
): Out<typeof S.Order> {
  return {
    id: order.id,
    supplierId: order.supplierId,
    lines: order.lines.map((line) => ({
      productId: line.productId,
      productName: text(line.product.name),
      unit: text(unitNameOf(line.product)),
      quantity: num(line.quantity),
      unitPrice: num(line.unitPrice),
      regularUnitPrice: num(line.regularUnitPrice),
      campaignId: line.campaignId,
    })),
    total: num(order.total),
    paymentMethod: order.paymentMethod,
    status: order.status,
    city: order.city,
    deliveryAddress: order.deliveryAddress,
    createdAt: order.createdAt.toISOString(),
    canReview:
      order.buyerId === user.id &&
      !user.supplierIds.includes(order.supplierId) &&
      order.supplier.status !== "suspended" &&
      order.status === "confirmed_receipt" &&
      order.review === null,
    hasReview: order.review !== null,
  };
}

export const reviewInclude = {
  order: {
    select: {
      lines: { select: { product: { select: { name: true } } } },
    },
  },
  author: { select: { name: true, phone: true } },
} satisfies Prisma.ReviewInclude;

export function serializeReview(
  review: Prisma.ReviewGetPayload<{ include: typeof reviewInclude }>,
): Out<typeof S.Review> {
  return {
    id: review.id,
    supplierId: review.supplierId,
    author: review.author.name ?? maskPhone(review.author.phone),
    productNames: review.order?.lines.map((line) => text(line.product.name)) ?? null,
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt.toISOString(),
  };
}

export function serializeUser(user: {
  id: string;
  phone: string;
  email: string | null;
  name: string | null;
  role: "buyer" | "admin";
  language: "en" | "ru" | "tj";
  supplierIds: string[];
}): Out<typeof S.User> {
  return {
    id: user.id,
    phone: user.phone,
    email: user.email,
    role: user.role,
    name: user.name,
    language: user.language,
    supplierIds: user.supplierIds,
  };
}

/** "+992925550101" -> "+992 ••• 0101" so reviews never expose a buyer's number. */
function maskPhone(phone: string) {
  return `${phone.slice(0, 4)} ••• ${phone.slice(-4)}`;
}
