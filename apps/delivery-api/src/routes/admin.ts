import { prisma } from "@stroybazaar/db";
import { stroyporter, type Prisma } from "@stroybazaar/delivery-db";
import { notFound, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { correctLoad, historyOf } from "../loads";
import type { Notify } from "../notices";
import { phonesOf } from "../people";
import * as S from "../schemas";
import { adminLoadInclude, serializeAdminLoad, serializeDriver, serializeSize } from "../serializers";

const sizeInclude = { prices: { orderBy: { city: "asc" } } } satisfies Prisma.VehicleSizeInclude;

async function adminDrivers(where: Prisma.DriverWhereInput) {
  const drivers = await stroyporter.driver.findMany({ where, include: { size: true }, orderBy: { updatedAt: "desc" }, take: 500 });
  const [history, phoneOf] = await Promise.all([historyOf(drivers.map((driver) => driver.id)), phonesOf(drivers)]);
  return drivers.map((driver) => ({ ...serializeDriver(driver), phone: phoneOf(driver.userId), ...history(driver.id) }));
}

async function adminDriver(id: string) {
  const [driver] = await adminDrivers({ id });
  if (!driver) throw notFound("Driver");
  return driver;
}

async function showLoads(loads: Prisma.LoadGetPayload<{ include: typeof adminLoadInclude }>[]) {
  const [phoneOf, suppliers] = await Promise.all([
    phonesOf(loads.map((load) => load.driver)),
    prisma.supplier.findMany({ where: { id: { in: [...new Set(loads.map((load) => load.supplierId))] } }, select: { id: true, name: true } }),
  ]);
  const names = new Map(suppliers.map((supplier) => [supplier.id, supplier.name]));
  return loads.map((load) => serializeAdminLoad(load, phoneOf, names.get(load.supplierId) ?? ""));
}

async function adminLoad(id: string) {
  const load = await stroyporter.load.findUnique({
    where: { id },
    include: { ...adminLoadInclude, events: { include: { driver: { select: { name: true } } }, orderBy: { createdAt: "asc" } } },
  });
  if (!load) throw notFound("Load");
  const actorIds = load.events.map((event) => event.actorId).filter((actor): actor is string => actor !== null);
  const actors = new Map((await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, phone: true } })).map((u) => [u.id, u.name ?? u.phone]));
  return {
    ...(await showLoads([load]))[0]!,
    pickupAddress: load.pickupAddress,
    deliveryAddress: load.deliveryAddress,
    note: load.note,
    arriveAt: load.arriveAt?.toISOString() ?? null,
    events: load.events.map((event) => ({
      kind: event.kind,
      driverName: event.driver?.name ?? null,
      actorName: (event.actorId && actors.get(event.actorId)) ?? null,
      late: event.late,
      note: event.note,
      at: event.createdAt.toISOString(),
    })),
  };
}

export function registerAdminRoutes(api: ApiRouter, notify: Notify) {
  const common = { tags: ["Admin"], access: ["admin"] as const };
  const size = async (id: string) => {
    const row = await stroyporter.vehicleSize.findUnique({ where: { id }, include: sizeInclude });
    if (!row) throw notFound("Vehicle size");
    return serializeSize(row);
  };

  api.route({
    ...common,
    method: "get",
    path: "/admin/sizes",
    summary: "Vehicle sizes with their prices",
    response: { status: 200, description: "OK.", schema: S.VehicleSize.array() },
    handler: async () => (await stroyporter.vehicleSize.findMany({ include: sizeInclude, orderBy: [{ position: "asc" }, { maxKg: "asc" }] })).map(serializeSize),
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/sizes",
    summary: "Add a vehicle size",
    body: S.VehicleSizeInput,
    response: { status: 201, description: "Added, without prices.", schema: S.VehicleSize },
    handler: async ({ body }) => serializeSize(await stroyporter.vehicleSize.create({ data: body, include: sizeInclude })),
  });

  api.route({
    ...common,
    method: "patch",
    path: "/admin/sizes/{id}",
    summary: "Change a vehicle size, or switch it off",
    params: S.IdParams,
    body: S.VehicleSizeUpdate,
    response: { status: 200, description: "Changed.", schema: S.VehicleSize },
    errors: [404],
    handler: async ({ params, body }) => {
      await size(params.id);
      await stroyporter.vehicleSize.update({ where: { id: params.id }, data: body });
      return size(params.id);
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/admin/sizes/{id}/prices",
    summary: "Set a size's price in each city",
    description: "Loads already posted keep their price.",
    params: S.IdParams,
    body: S.PricesInput,
    response: { status: 200, description: "Saved.", schema: S.VehicleSize },
    errors: [404],
    handler: async ({ params, body }) => {
      await size(params.id);
      const prices = [...new Map(body.prices.map((price) => [price.city, price])).values()];
      await stroyporter.$transaction([
        stroyporter.deliveryPrice.deleteMany({ where: { sizeId: params.id } }),
        stroyporter.deliveryPrice.createMany({ data: prices.map((price) => ({ ...price, sizeId: params.id })) }),
      ]);
      return size(params.id);
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/drivers",
    summary: "Drivers, newest change first",
    query: S.AdminDriversQuery,
    response: { status: 200, description: "OK.", schema: S.AdminDriver.array() },
    handler: ({ query }) => adminDrivers({ status: query.status }),
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/drivers/{id}",
    summary: "One driver",
    params: S.IdParams,
    response: { status: 200, description: "OK.", schema: S.AdminDriver },
    errors: [404],
    handler: ({ params }) => adminDriver(params.id),
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/drivers/{id}/status",
    summary: "Approve, reject or suspend a driver",
    description: "Rejecting and suspending need a `reason`, which the driver sees (422 `REASON_REQUIRED`). Approved and rejected drivers get an SMS. Loads a suspended driver already has go on.",
    params: S.IdParams,
    body: S.DriverStatusInput,
    response: { status: 200, description: "Changed.", schema: S.AdminDriver },
    errors: [404],
    handler: async ({ params, body }) => {
      if (body.status !== "approved" && !body.reason) throw unprocessable("REASON_REQUIRED", "Write the reason; the driver sees it.");
      const before = await stroyporter.driver.findUnique({ where: { id: params.id } });
      if (!before) throw notFound("Driver");
      await stroyporter.driver.update({ where: { id: params.id }, data: { status: body.status, statusReason: body.status === "approved" ? null : body.reason } });
      if (body.status !== before.status && body.status !== "suspended") await notify(body.status, before.userId);
      return adminDriver(params.id);
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/loads",
    summary: "Loads, newest first",
    query: S.AdminLoadsQuery,
    response: { status: 200, description: "OK, at most 200.", schema: S.AdminLoad.array() },
    handler: async ({ query }) =>
      showLoads(await stroyporter.load.findMany({ where: query, include: adminLoadInclude, orderBy: { createdAt: "desc" }, take: 200 })),
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/loads/{id}",
    summary: "One load with every step",
    params: S.IdParams,
    response: { status: 200, description: "OK.", schema: S.AdminLoadDetail },
    errors: [404],
    handler: ({ params }) => adminLoad(params.id),
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/loads/{id}/correct",
    summary: "End a stuck load",
    description: "`delivered` marks the order delivered too. `cancelled` gives the order back to the supplier, also after pickup, and tells the driver by SMS.",
    params: S.IdParams,
    body: S.CorrectInput,
    response: { status: 200, description: "Ended.", schema: S.AdminLoadDetail },
    errors: [404, 409],
    handler: async ({ user, params, body }) => {
      const driver = await correctLoad(params.id, body.status, body.reason, user.id);
      if (driver) await notify("load_cancelled", driver);
      return adminLoad(params.id);
    },
  });
}
