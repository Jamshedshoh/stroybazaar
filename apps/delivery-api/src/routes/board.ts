import { stroyporter } from "@stroybazaar/delivery-db";
import { unprocessable, type ApiRouter } from "@stroybazaar/server";
import { LOAD_EXPIRES_HOURS, loadFit } from "@stroybazaar/shared";
import { driverBusy, isBusy, isStale, loadChanged, staleBefore, withLoad } from "../loads";
import * as S from "../schemas";
import { loadBasics, sizeRef } from "../serializers";
import { approvedDriver } from "./drivers";

const HOUR = 60 * 60 * 1000;
/** A clock a little behind, or a form open for a few minutes, still counts as now. */
const GRACE_MS = 10 * 60 * 1000;

type Vehicle = { size: { maxKg: number }; capacityKg: number };
const fitOf = (load: { size: { maxKg: number }; weightKg: number }, driver: Vehicle) =>
  loadFit({ sizeMaxKg: load.size.maxKg, weightKg: load.weightKg }, { sizeMaxKg: driver.size.maxKg, capacityKg: driver.capacityKg });

export function registerBoardRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/sizes",
    tags: ["Driver"],
    summary: "Vehicle sizes a driver can register",
    access: "authenticated",
    response: { status: 200, description: "OK, smallest first.", schema: S.VehicleSizeRef.array() },
    handler: async () => (await stroyporter.vehicleSize.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { maxKg: "asc" }] })).map(sizeRef),
  });

  const common = { tags: ["Load board"], access: "authenticated" as const };

  api.route({
    ...common,
    method: "get",
    path: "/board",
    summary: "Loads you can ask for in your cities",
    description: "Soonest first. Addresses, names and phones are shown only to the chosen driver.",
    response: { status: 200, description: "OK.", schema: S.BoardLoad.array() },
    errors: [403],
    handler: async ({ user }) => {
      const driver = await approvedDriver(user);
      const loads = await stroyporter.load.findMany({
        where: { status: "open", city: { in: driver.cities }, readyAt: { gte: staleBefore() } },
        include: {
          size: true,
          requests: { where: { driverId: driver.id, status: "waiting" } },
          _count: { select: { requests: { where: { status: "waiting" } } } },
        },
        orderBy: { readyAt: "asc" },
        take: 200,
      });
      return loads.map((load) => ({
        ...loadBasics(load),
        asked: load._count.requests,
        fit: fitOf(load, driver),
        myRequest: load.requests[0] ? { arriveAt: load.requests[0].arriveAt.toISOString() } : null,
      }));
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/board/{loadId}/request",
    summary: "Ask for a load, or change when you can arrive",
    description:
      "409 `LOAD_CHANGED` when it left the board, 409 `DRIVER_BUSY` with another load within 2 hours, 422 `VEHICLE_TOO_SMALL`, 422 `BAD_ARRIVAL_TIME` for a time past or after the load leaves the board.",
    params: S.LoadParams,
    body: S.AskInput,
    response: { status: 200, description: "Asked.", schema: S.AskInput },
    errors: [403, 404, 409],
    handler: async ({ user, params, body }) => {
      const driver = await approvedDriver(user);
      const arriveAt = new Date(body.arriveAt);
      await withLoad(params.loadId, async (tx, load) => {
        if (load.status !== "open" || isStale(load) || !driver.cities.includes(load.city)) throw loadChanged();
        const size = await tx.vehicleSize.findUniqueOrThrow({ where: { id: load.sizeId } });
        if (fitOf({ size, weightKg: load.weightKg }, driver) !== "ok") throw unprocessable("VEHICLE_TOO_SMALL", "Your vehicle is too small for this load.");
        if (arriveAt.getTime() < Date.now() - GRACE_MS || arriveAt.getTime() > load.readyAt.getTime() + LOAD_EXPIRES_HOURS * HOUR) {
          throw unprocessable("BAD_ARRIVAL_TIME", "Choose a time from now until a day after the load is ready.");
        }
        if (await isBusy(tx, driver.id, arriveAt, load.id)) throw driverBusy();
        await tx.loadRequest.upsert({
          where: { loadId_driverId: { loadId: load.id, driverId: driver.id } },
          create: { loadId: load.id, driverId: driver.id, arriveAt },
          update: { arriveAt, status: "waiting" },
        });
      });
      return { arriveAt: arriveAt.toISOString() };
    },
  });

  api.route({
    ...common,
    method: "delete",
    path: "/board/{loadId}/request",
    summary: "Stop asking for a load",
    description: "409 `LOAD_CHANGED` when you were chosen meanwhile: cancel it under My loads instead.",
    params: S.LoadParams,
    response: { status: 204, description: "Withdrawn." },
    errors: [403, 404, 409],
    handler: async ({ user, params }) => {
      const driver = await approvedDriver(user);
      await withLoad(params.loadId, async (tx, load) => {
        if (load.driverId === driver.id) throw loadChanged();
        await tx.loadRequest.updateMany({ where: { loadId: load.id, driverId: driver.id, status: "waiting" }, data: { status: "withdrawn" } });
      });
    },
  });
}
