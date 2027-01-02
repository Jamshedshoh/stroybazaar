import { prisma, type OwnDriver } from "@stroybazaar/db";
import { coversDelivery, forgetDriver, notFound, SupplierHeader, supplierIdOf, unprocessable, type ApiRouter, type AuthUser, type OwnDriverCopy, type SupplierHeaders } from "@stroybazaar/server";
import { priceRange } from "@stroybazaar/shared";
import type { Notify } from "../notices";
import { driverPhone } from "../phones";
import * as S from "../schemas";

async function settingsOf(supplierId: string) {
  const [supplier, prices] = await Promise.all([
    prisma.supplier.findUniqueOrThrow({ where: { id: supplierId }, include: { pickups: { orderBy: { city: "asc" } } } }),
    prisma.deliveryPrice.findMany({ where: { size: { active: true } }, orderBy: { city: "asc" } }),
  ]);
  return {
    covered: coversDelivery(supplier),
    pickups: supplier.pickups.map(({ city, address, note }) => ({ city, address, note })),
    cities: supplier.cities,
    citiesWithoutPickup: supplier.cities.filter((city) => !supplier.pickups.some((place) => place.city === city)),
    ranges: [...new Set(prices.map((price) => price.city))].map((city) => ({ city, ...priceRange(prices.filter((price) => price.city === city).map((price) => price.amount.toNumber()))! })),
    // Read by supplier phone apps from before the load board closed: without them their overview fails.
    pickup: supplier.pickups.length > 0,
    buyerDriver: false,
    driversOn: false,
    citiesWithoutWay: [],
  };
}

/** The supplier's own driver as an order keeps them, so later changes don't rewrite the past. */
export const copyOf = ({ name, phone, vehicle, plate }: OwnDriver): OwnDriverCopy => ({ name, phone, vehicle, plate });
const serializeOwnDriver = (driver: OwnDriver) => ({ id: driver.id, ...copyOf(driver), phoneOk: driverPhone(driver.phone) === driver.phone });

/** A saved driver of this supplier. */
export async function ownDriver(user: AuthUser, headers: SupplierHeaders, id: string) {
  const driver = await prisma.ownDriver.findFirst({ where: { id, supplierId: supplierIdOf(user, headers) } });
  if (!driver) throw notFound("Driver");
  return driver;
}

const readPhone = (input: string) => {
  const phone = driverPhone(input);
  if (!phone) throw unprocessable("BAD_PHONE", "Enter the driver's phone number. They sign in with it.");
  return phone;
};

/** Orders a driver still has to deliver. */
const UNDER_WAY = ["confirmed", "out_for_delivery"] as const;

/** What the supplier sets up: who pays for delivery, where buyers pick up, and their own drivers. */
export function registerSupplierRoutes(api: ApiRouter, notify: Notify) {
  const common = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader };

  api.route({
    ...common,
    method: "get",
    path: "/supplier/delivery-settings",
    summary: "How your orders can reach buyers",
    response: { status: 200, description: "OK.", schema: S.DeliverySettings },
    errors: [403, 409],
    handler: ({ user, headers }) => settingsOf(supplierIdOf(user, headers)),
  });

  api.route({
    ...common,
    method: "patch",
    path: "/supplier/delivery-settings",
    summary: "Say whether you cover delivery, and where buyers can pick up",
    description: "For new orders only. Buyers can pick up in every city with an address.",
    body: S.DeliverySettingsInput,
    response: { status: 200, description: "Saved.", schema: S.DeliverySettings },
    errors: [403, 409],
    handler: async ({ user, headers, body }) => {
      const supplierId = supplierIdOf(user, headers);
      const places = body.pickups && [...new Map(body.pickups.map((place) => [place.city, { ...place, area: "", note: place.note || null, supplierId }])).values()];
      await prisma.$transaction([
        ...(body.covered === undefined ? [] : [prisma.supplier.update({ where: { id: supplierId }, data: { ways: [body.covered ? "supplier" : "supplier_priced"] } })]),
        ...(places ? [prisma.supplierPickup.deleteMany({ where: { supplierId } }), prisma.supplierPickup.createMany({ data: places })] : []),
      ]);
      return settingsOf(supplierId);
    },
  });

  // Own drivers ----------------------------------------------------------------------------------

  api.route({
    ...common,
    method: "get",
    path: "/supplier/own-drivers",
    summary: "Your own drivers",
    response: { status: 200, description: "OK, by name.", schema: S.OwnDriver.array() },
    errors: [403, 409],
    handler: async ({ user, headers }) => (await prisma.ownDriver.findMany({ where: { supplierId: supplierIdOf(user, headers) }, orderBy: { name: "asc" } })).map(serializeOwnDriver),
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/own-drivers",
    summary: "Add a driver of your own",
    description: "StroyBazaar doesn't check them: you have, and you answer for them. They sign in on the drivers' website with this phone number and see the orders you give them. 422 `BAD_PHONE`.",
    body: S.NewOwnDriver,
    response: { status: 201, description: "Added.", schema: S.OwnDriver },
    errors: [403, 409],
    handler: async ({ user, headers, body: { checked: _, ...body } }) =>
      serializeOwnDriver(await prisma.ownDriver.create({ data: { ...body, phone: readPhone(body.phone), supplierId: supplierIdOf(user, headers) } })),
  });

  api.route({
    ...common,
    method: "put",
    path: "/supplier/own-drivers/{id}",
    summary: "Change a driver of your own",
    description: "Orders they still have to deliver follow; past ones keep the old details. With a new number, the old one sees nothing any more. 422 `BAD_PHONE`.",
    params: S.IdParams,
    body: S.OwnDriverInput,
    response: { status: 200, description: "Changed.", schema: S.OwnDriver },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const before = await ownDriver(user, headers, params.id);
      const data = { ...body, phone: readPhone(body.phone) };
      const theirs = { ownDriverId: params.id, status: { in: [...UNDER_WAY] } };
      const [after, count] = await prisma.$transaction(async (tx) => {
        const row = await tx.ownDriver.update({ where: { id: params.id }, data });
        const orders = await tx.order.updateMany({ where: theirs, data: { ownDriver: data } });
        if (row.phone !== before.phone) await forgetDriver(tx, theirs);
        return [row, orders.count] as const;
      });
      if (count && after.phone !== before.phone) await notify("order_given", after.phone);
      return serializeOwnDriver(after);
    },
  });

  api.route({
    ...common,
    method: "delete",
    path: "/supplier/own-drivers/{id}",
    summary: "Remove a driver of your own",
    description: "They see your orders no longer. Orders keep their name; move the ones they had yourself, or name someone else.",
    params: S.IdParams,
    response: { status: 204, description: "Removed." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const driver = await ownDriver(user, headers, params.id);
      const had = await prisma.order.count({ where: { ownDriverId: driver.id, status: "confirmed" } });
      await prisma.$transaction(async (tx) => {
        // The orders first, then what is kept of them, as everywhere.
        const orders = await tx.order.updateManyAndReturn({ where: { ownDriverId: driver.id, status: { in: [...UNDER_WAY] } }, data: { ownDriverId: null }, select: { id: true } });
        await forgetDriver(tx, { id: { in: orders.map(({ id }) => id) } });
        await tx.ownDriver.deleteMany({ where: { id: driver.id } });
      });
      if (had) await notify("order_taken_away", driver.phone);
    },
  });
}
