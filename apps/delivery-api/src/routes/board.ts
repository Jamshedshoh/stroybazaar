import { prisma } from "@stroybazaar/db";
import { unprocessable, type ApiRouter } from "@stroybazaar/server";
import { LOAD_EXPIRES_HOURS } from "@stroybazaar/shared";
import { driverBusy, fitOf, goodsInclude, isBusy, isStale, loadChanged, pastBefore, staleBefore, withLoad } from "../loads";
import * as S from "../schemas";
import { loadBasics, sizeRef } from "../serializers";
import type { TellBuyer } from "../notices";
import { readyDriver } from "./drivers";

const HOUR = 60 * 60 * 1000;

export function registerBoardRoutes(api: ApiRouter, tellBuyer: TellBuyer) {
  api.route({
    method: "get",
    path: "/sizes",
    tags: ["Driver"],
    summary: "Vehicle sizes a driver can register",
    access: "authenticated",
    response: { status: 200, description: "OK, smallest first.", schema: S.VehicleSizeRef.array() },
    handler: async () => (await prisma.vehicleSize.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { maxKg: "asc" }] })).map(sizeRef),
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
      const driver = await readyDriver(user);
      // A request whose arrival time has passed no longer counts: the driver can ask again with a new one.
      const waiting = { status: "waiting" as const, arriveAt: { gte: pastBefore() } };
      const loads = await prisma.load.findMany({
        where: { status: "open", city: { in: driver.cities }, readyAt: { gte: staleBefore() } },
        include: {
          ...goodsInclude,
          requests: { where: { driverId: driver.id, ...waiting } },
          _count: { select: { requests: { where: waiting } } },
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
      const driver = await readyDriver(user);
      const arriveAt = new Date(body.arriveAt);
      const firstForBuyer = await withLoad(params.loadId, async (tx, load) => {
        if (load.status !== "open" || isStale(load) || !driver.cities.includes(load.city)) throw loadChanged();
        const size = await tx.vehicleSize.findUniqueOrThrow({ where: { id: load.sizeId } });
        if (fitOf({ size, weightKg: load.weightKg }, driver) !== "ok") throw unprocessable("VEHICLE_TOO_SMALL", "Your vehicle is too small for this load.");
        if (arriveAt < pastBefore() || arriveAt.getTime() > load.readyAt.getTime() + LOAD_EXPIRES_HOURS * HOUR) {
          throw unprocessable("BAD_ARRIVAL_TIME", "Choose a time from now until a day after the load is ready.");
        }
        if (await isBusy(tx, driver.id, arriveAt, load.id)) throw driverBusy();
        // Any earlier request, also a withdrawn one, means the buyer has been told.
        const first = load.arrangedBy === "buyer" && (await tx.loadRequest.count({ where: { loadId: load.id } })) === 0;
        await tx.loadRequest.upsert({
          where: { loadId_driverId: { loadId: load.id, driverId: driver.id } },
          create: { loadId: load.id, driverId: driver.id, arriveAt },
          update: { arriveAt, status: "waiting" },
        });
        return first ? load.orderId : null;
      });
      if (firstForBuyer) await tellBuyer("driver_asked", firstForBuyer);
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
      const driver = await readyDriver(user);
      await withLoad(params.loadId, async (tx, load) => {
        if (load.driverId === driver.id) throw loadChanged();
        await tx.loadRequest.updateMany({ where: { loadId: load.id, driverId: driver.id, status: "waiting" }, data: { status: "withdrawn" } });
      });
    },
  });
}
