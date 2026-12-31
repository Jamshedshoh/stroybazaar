import type { DriverRating, Handover, Load, Prisma, RaterKind } from "@stroybazaar/db";
import { dayOf, unitNameOf, type z } from "@stroybazaar/server";
import { CHOOSE_REMINDER_MINUTES } from "@stroybazaar/shared";
import { canBeChosen, canRate, canTakeLoads, goodsInclude, historyOf, isStale, vehicleStatusOf } from "./loads";
import type * as S from "./schemas";

type Out<T extends z.ZodType> = z.input<T>;

const iso = (date: Date | null) => date?.toISOString() ?? null;

export const text = (value: Prisma.JsonValue) => value as Out<typeof S.LocalizedText>;

export const sizeRef = (size: { id: string; name: Prisma.JsonValue; maxKg: number }): Out<typeof S.VehicleSizeRef> => ({
  id: size.id,
  name: text(size.name),
  maxKg: size.maxKg,
});

export const serializeDriver = (driver: Prisma.DriverGetPayload<{ include: { size: true } }>): Out<typeof S.Driver> => ({
  id: driver.id,
  status: driver.status,
  statusReason: driver.statusReason,
  name: driver.name,
  size: sizeRef(driver.size),
  capacityKg: driver.capacityKg,
  plate: driver.plate,
  cities: driver.cities,
  licencePhotoId: driver.licencePhotoId,
  vehiclePhotoId: driver.vehiclePhotoId,
  backPhotoId: driver.backPhotoId,
  sidePhotoId: driver.sidePhotoId,
  cargoPhotoId: driver.cargoPhotoId,
  certificatePhotoId: driver.certificatePhotoId,
  vehicle: {
    status: vehicleStatusOf(driver),
    inPerson: driver.vehicleInPerson,
    note: driver.vehicleNote,
    testedAt: iso(driver.vehicleTestedAt),
    validUntil: driver.vehicleValidUntil && dayOf(driver.vehicleValidUntil),
  },
  canTakeLoads: canTakeLoads(driver),
  createdAt: driver.createdAt.toISOString(),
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
  // An open load past its 24 hours reads as expired even before the upkeep ends it.
  status: isStale(load) ? ("expired" as const) : load.status,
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
  ratings: true,
  requests: { where: { status: "waiting" }, include: { driver: { include: { size: true } } } },
} satisfies Prisma.LoadInclude;

const ratingBy = (ratings: DriverRating[], by: RaterKind) => {
  const mine = ratings.find((rating) => rating.by === by);
  return mine ? { stars: mine.stars, comment: mine.comment } : null;
};

const progress = (load: Load & { driver: DriverRow | null; ratings: DriverRating[] }, by: RaterKind) => {
  const yourRating = ratingBy(load.ratings, by);
  return {
    driver: load.driver && driverContact(load.driver),
    arriveAt: iso(load.arriveAt),
    pickedUpAt: iso(load.pickedUpAt),
    deliveredAt: iso(load.deliveredAt),
    canRate: canRate(load, yourRating !== null),
    yourRating,
  };
};

export const serializeSupplierLoad = (load: Prisma.LoadGetPayload<{ include: typeof supplierLoadInclude }>): Out<typeof S.SupplierLoad> => ({
  ...loadBasics(load),
  ...progress(load, "supplier"),
  orderId: load.orderId,
  pickupAddress: load.pickupAddress,
  note: load.note,
  asked: load.requests.filter((request) => canBeChosen(load, request)).length,
  createdAt: load.createdAt.toISOString(),
});

export const serializeHandover = (handover: Handover): Out<typeof S.Handover> => ({
  weightKg: handover.weightKg,
  pickupAddress: handover.pickupAddress,
  pickupArea: handover.pickupArea,
  readyAt: handover.readyAt.toISOString(),
  note: handover.note,
});

/** An hour on the board and nobody chosen. */
export const needsReminder = (load: Load) => load.status === "open" && !isStale(load) && Date.now() - load.createdAt.getTime() > CHOOSE_REMINDER_MINUTES * 60_000;

type LoadWithRequests = Prisma.LoadGetPayload<{ include: typeof supplierLoadInclude }>;

/** The drivers who can be chosen for each load, with their history; `forYou` picks the past deliveries counted as yours. */
export async function candidatesFor(loads: LoadWithRequests[], forYou: Prisma.LoadWhereInput) {
  const requests = (load: LoadWithRequests) => load.requests.filter((request) => canBeChosen(load, request));
  const history = await historyOf([...new Set(loads.flatMap(requests).map((request) => request.driverId))], forYou);
  return (load: LoadWithRequests): Out<typeof S.Candidate>[] =>
    requests(load).map(({ id, driver, arriveAt }) => ({
      requestId: id, name: driver.name, size: sizeRef(driver.size), capacityKg: driver.capacityKg, ...history(driver.id), arriveAt: arriveAt.toISOString(),
    }));
}

export const buyerLoadInclude = { driver: { include: contactInclude }, ratings: true } satisfies Prisma.LoadInclude;

/** What a load its buyer posted looks like to them. */
export const serializeArrangedLoad = (load: LoadWithRequests): Out<typeof S.ArrangedLoad> => ({
  ...loadBasics(load),
  ...progress(load, "buyer"),
  asked: load.requests.filter((request) => canBeChosen(load, request)).length,
  createdAt: load.createdAt.toISOString(),
});

/** The buyer never sees what the delivery costs the supplier. */
export const serializeBuyerDelivery = (load: Prisma.LoadGetPayload<{ include: typeof buyerLoadInclude }>) => ({
  status: load.status,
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
