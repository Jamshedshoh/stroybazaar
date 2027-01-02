import { prisma } from "@stroybazaar/db";
import { beforeEach, expect, it } from "vitest";
import { as, market, order, PLACE, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});

it("forgets the first driver's time and turn when another gets the order, not the supplier's time", async () => {
  const driver = (phone: string) => prisma.ownDriver.create({ data: { supplierId: m.yard.id, name: phone, phone, vehicle: "Porter", plate: "1" } });
  const [one, two] = [await driver("+992900000001"), await driver("+992900000002")];
  const pickup = { address: PLACE.address, note: "" };
  const give = (id: string, ownDriverId: string) => as(m.yard.staff.token).put(`/supplier/orders/${id}/own-driver`, { ownDriverId, pickup }).expect(204);
  const at = new Date();
  for (const arriveBy of ["driver", "supplier"] as const) {
    const { id } = await order(m.yard.id, m.buyer.id);
    await give(id, one.id);
    await prisma.tracking.create({ data: { orderId: id, chosen: true, nextAt: at, arriveAt: at, arriveBy } });
    await give(id, one.id);
    expect(await prisma.tracking.findUnique({ where: { orderId: id } })).toMatchObject({ nextAt: at, arriveAt: at });
    await give(id, two.id);
    expect(await prisma.tracking.findUnique({ where: { orderId: id } })).toMatchObject({ chosen: true, nextAt: null, arriveAt: arriveBy === "driver" ? null : at });
  }
});
