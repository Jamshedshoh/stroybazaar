import { prisma, type Driver, type Prisma } from "@stroybazaar/db";
import { conflict, notFound, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { tajikToday } from "@stroybazaar/shared";
import { canTakeLoads, correctLoad, historyOf } from "../loads";
import type { Notify } from "../notices";
import * as S from "../schemas";
import { adminLoadInclude, serializeAdminLoad, serializeDriver, serializeSize } from "../serializers";

const sizeInclude = { prices: { orderBy: { city: "asc" } } } satisfies Prisma.VehicleSizeInclude;
const driverInclude = { size: true, user: { select: { phone: true } } } satisfies Prisma.DriverInclude;

async function adminDrivers(where: Prisma.DriverWhereInput) {
  const drivers = await prisma.driver.findMany({ where, include: driverInclude, orderBy: { updatedAt: "desc" }, take: 500 });
  const history = await historyOf(drivers.map((driver) => driver.id));
  return drivers.map((driver) => ({ ...serializeDriver(driver), phone: driver.user.phone, updatedAt: driver.updatedAt.toISOString(), ...history(driver.id) }));
}

async function adminDriver(id: string) {
  const [driver] = await adminDrivers({ id });
  if (!driver) throw notFound("Driver");
  return driver;
}

/** What an admin decides about a driver. 409 `DRIVER_CHANGED` when it isn't the driver they were looking at any more. */
async function decide(id: string, seen: string | undefined, dataFor: (driver: Driver) => Prisma.DriverUpdateManyMutationInput) {
  const before = await prisma.driver.findUnique({ where: { id }, include: { user: true } });
  if (!before) throw notFound("Driver");
  const { count } = await prisma.driver.updateMany({ where: { id, updatedAt: seen ? new Date(seen) : before.updatedAt }, data: dataFor(before) });
  if (!count) throw conflict("DRIVER_CHANGED", "The driver has changed their details meanwhile. Reload the page.");
  const after = await adminDriver(id);
  return { before, after, startsNow: after.canTakeLoads && !canTakeLoads(before) };
}

const vehicleWhere = (status: S.VehicleTestStatusValue | undefined): Prisma.DriverWhereInput => {
  const today = new Date(tajikToday());
  if (status === "expired") return { vehicleStatus: "passed", vehicleValidUntil: { lt: today } };
  return status === "passed" ? { vehicleStatus: status, vehicleValidUntil: { gte: today } } : { vehicleStatus: status };
};

async function adminLoad(id: string) {
  const load = await prisma.load.findUnique({
    where: { id },
    include: { ...adminLoadInclude, events: { include: { driver: { select: { name: true } } }, orderBy: { createdAt: "asc" } } },
  });
  if (!load) throw notFound("Load");
  const actorIds = load.events.map((event) => event.actorId).filter((actor): actor is string => actor !== null);
  const actors = new Map((await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, phone: true } })).map((u) => [u.id, u.name ?? u.phone]));
  return {
    ...serializeAdminLoad(load),
    pickupAddress: load.pickupAddress,
    deliveryAddress: load.order.deliveryAddress,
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
    const row = await prisma.vehicleSize.findUnique({ where: { id }, include: sizeInclude });
    if (!row) throw notFound("Vehicle size");
    return serializeSize(row);
  };

  api.route({
    ...common,
    method: "get",
    path: "/admin/sizes",
    summary: "Vehicle sizes with their prices",
    response: { status: 200, description: "OK.", schema: S.VehicleSize.array() },
    handler: async () => (await prisma.vehicleSize.findMany({ include: sizeInclude, orderBy: [{ position: "asc" }, { maxKg: "asc" }] })).map(serializeSize),
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/sizes",
    summary: "Add a vehicle size",
    body: S.VehicleSizeInput,
    response: { status: 201, description: "Added, without prices.", schema: S.VehicleSize },
    handler: async ({ body }) => serializeSize(await prisma.vehicleSize.create({ data: body, include: sizeInclude })),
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
      await prisma.vehicleSize.update({ where: { id: params.id }, data: body });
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
      await prisma.$transaction([
        prisma.deliveryPrice.deleteMany({ where: { sizeId: params.id } }),
        prisma.deliveryPrice.createMany({ data: prices.map((price) => ({ ...price, sizeId: params.id })) }),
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
    handler: ({ query }) => adminDrivers({ status: query.status, ...vehicleWhere(query.vehicle) }),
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
    description: "Rejecting and suspending need a `reason`, which the driver sees (422 `REASON_REQUIRED`). A rejected driver gets an SMS, and so does one who can start now: approved, with a tested vehicle. Loads a suspended driver already has go on.",
    params: S.IdParams,
    body: S.DriverStatusInput,
    response: { status: 200, description: "Changed.", schema: S.AdminDriver },
    errors: [404, 409],
    handler: async ({ params, body }) => {
      if (body.status !== "approved" && !body.reason) throw unprocessable("REASON_REQUIRED", "Write the reason; the driver sees it.");
      const { before, after, startsNow } = await decide(params.id, body.seen, () => ({
        status: body.status,
        statusReason: body.status === "approved" ? null : body.reason,
      }));
      if (startsNow) await notify("approved", before.user);
      else if (body.status === "rejected" && before.status !== "rejected") await notify("rejected", before.user);
      return after;
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/drivers/{id}/vehicle",
    summary: "Pass or fail a driver's vehicle, or call it in",
    description:
      "Judged by the inspection certificate and the photos. `in_person` calls the vehicle in for a test by StroyBazaar: no new loads until it has passed. Passing needs the certificate's last day (422 `VALID_UNTIL_REQUIRED`) and all photos (422 `PHOTOS_MISSING`); the others need a `note`, which the driver sees (422 `REASON_REQUIRED`). The driver gets an SMS when it failed, when it is called in, and when they can start. Loads they already have go on.",
    params: S.IdParams,
    body: S.VehicleTestInput,
    response: { status: 200, description: "Saved.", schema: S.AdminDriver },
    errors: [404, 409],
    handler: async ({ params, body: { result, validUntil, note, seen } }) => {
      if (result !== "passed" && !note) throw unprocessable("REASON_REQUIRED", "Write the reason; the driver sees it.");
      if (result === "passed" && (!validUntil || validUntil < tajikToday())) {
        throw unprocessable("VALID_UNTIL_REQUIRED", "Enter the certificate's last day, today or later.");
      }
      const { before, after, startsNow } = await decide(params.id, seen, (driver) => {
        if (result === "in_person") return { vehicleStatus: "pending", vehicleInPerson: true, vehicleNote: note, vehicleTestedAt: null, vehicleValidUntil: null };
        if (result === "failed") return { vehicleStatus: "failed", vehicleNote: note, vehicleTestedAt: new Date(), vehicleValidUntil: null };
        if (!driver.backPhotoId || !driver.sidePhotoId || !driver.cargoPhotoId || !driver.certificatePhotoId) {
          throw unprocessable("PHOTOS_MISSING", "The driver hasn't added the certificate and all the photos yet.");
        }
        return { vehicleStatus: "passed", vehicleNote: null, vehicleTestedAt: new Date(), vehicleValidUntil: new Date(validUntil!) };
      });
      if (startsNow) await notify("approved", before.user);
      else if (result !== "passed") await notify(result === "failed" ? "vehicle_failed" : "vehicle_in_person", before.user);
      return after;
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
      (await prisma.load.findMany({ where: query, include: adminLoadInclude, orderBy: { createdAt: "desc" }, take: 200 })).map(serializeAdminLoad),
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
