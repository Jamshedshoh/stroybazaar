import type { Load, Prisma, RaterKind } from "@stroybazaar/db";
import { unitNameOf, type z } from "@stroybazaar/server";
import { goodsInclude } from "./loads";
import type * as S from "./schemas";

type Out<T extends z.ZodType> = z.input<T>;

const iso = (date: Date | null) => date?.toISOString() ?? null;

export const text = (value: Prisma.JsonValue) => value as Out<typeof S.LocalizedText>;

export const sizeRef = (size: { id: string; name: Prisma.JsonValue; maxKg: number }): Out<typeof S.VehicleSizeRef> => ({
  id: size.id,
  name: text(size.name),
  maxKg: size.maxKg,
});

// Loads --------------------------------------------------------------------------------------------

const num = (value: Prisma.Decimal) => Number(value);

type LoadRow = Prisma.LoadGetPayload<{ include: typeof goodsInclude }>;
type DriverRow = Prisma.DriverGetPayload<{ include: { size: true; user: { select: { phone: true } } } }>;

export const serializeSize = (size: Prisma.VehicleSizeGetPayload<{ include: { prices: true } }>): Out<typeof S.VehicleSize> => ({
  ...sizeRef(size),
  position: size.position,
  active: size.active,
  prices: size.prices.map((price) => ({ city: price.city, amount: num(price.amount) })),
});

/** What anyone who sees the load may see: no address, name or phone. */
export const loadBasics = (load: LoadRow) => ({
  id: load.id,
  status: load.status,
  city: load.city,
  goods: load.order.lines.map((line) => ({ name: text(line.product.name), quantity: num(line.quantity), unit: text(unitNameOf(line.product)) })),
  weightKg: load.weightKg,
  size: sizeRef(load.size),
  price: num(load.price),
  arrangedBy: load.arrangedBy,
  pickupArea: load.pickupArea,
  dropoffArea: load.dropoffArea,
  readyAt: load.readyAt.toISOString(),
});

export const driverContact = (driver: DriverRow): Out<typeof S.DriverContact> => ({
  name: driver.name,
  phone: driver.user.phone,
  plate: driver.plate,
  vehicle: text(driver.size.name),
});

export const contactInclude = { size: true, user: { select: { phone: true } } } satisfies Prisma.DriverInclude;

export const supplierLoadInclude = {
  ...goodsInclude,
  driver: { include: contactInclude },
} satisfies Prisma.LoadInclude;
export const buyerLoadInclude = { driver: { include: contactInclude } } satisfies Prisma.LoadInclude;

const progress = (load: Load & { driver: DriverRow | null }, by: RaterKind) => ({
  id: load.id,
  driver: load.driver && driverContact(load.driver),
  arriveAt: iso(load.arriveAt),
  pickedUpAt: iso(load.pickedUpAt),
  deliveredAt: iso(load.deliveredAt),
  canDrop: load.status === "assigned" && load.arrangedBy === by,
});

export const serializeSupplierLoad = (load: Prisma.LoadGetPayload<{ include: typeof supplierLoadInclude }>): Out<typeof S.SupplierLoad> => ({
  ...loadBasics(load),
  ...progress(load, "supplier"),
  orderId: load.orderId,
});

/** The price only when the buyer pays it: never what the delivery costs the supplier. */
export const serializeBuyerDelivery = (load: Prisma.LoadGetPayload<{ include: typeof buyerLoadInclude }>) => ({
  status: load.status,
  youPay: load.arrangedBy === "buyer" ? num(load.price) : null,
  ...progress(load, "buyer"),
});

export const adminLoadInclude = { ...goodsInclude, supplier: { select: { name: true } }, driver: { include: contactInclude } } satisfies Prisma.LoadInclude;

export const serializeAdminLoad = (load: Prisma.LoadGetPayload<{ include: typeof adminLoadInclude }>): Out<typeof S.AdminLoad> => ({
  ...loadBasics(load),
  orderId: load.orderId,
  supplierName: load.supplier.name,
  driver: load.driver && { id: load.driver.id, ...driverContact(load.driver) },
  createdAt: load.createdAt.toISOString(),
});
