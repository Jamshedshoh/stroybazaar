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

it.each(["changes the plate", "changes the number", "removes the driver"])("keeps what the driver said only while it is the same driver: the supplier %s", async (how) => {
  const staff = as(m.yard.staff.token);
  const karim = { name: "Karim", phone: "+992900000001", vehicle: "Kamaz", plate: "1" };
  const driver = await prisma.ownDriver.create({ data: { ...karim, supplierId: m.yard.id } });
  const { id } = await order(m.yard.id, m.buyer.id);
  await staff.put(`/supplier/orders/${id}/own-driver`, { ownDriverId: driver.id, pickup: { address: PLACE.address, note: "" } }).expect(204);
  const said = { nextAt: new Date(), arriveAt: new Date(), arriveBy: "driver" as const };
  await prisma.tracking.create({ data: { orderId: id, chosen: true, ...said } });
  if (how === "removes the driver") await staff.del(`/supplier/own-drivers/${driver.id}`).expect(204);
  else await staff.put(`/supplier/own-drivers/${driver.id}`, { ...karim, ...(how === "changes the plate" ? { plate: "2" } : { phone: "+992900000002" }) }).expect(200);
  expect(await prisma.tracking.findUnique({ where: { orderId: id } })).toMatchObject(how === "changes the plate" ? said : { chosen: true, nextAt: null, arriveAt: null, arriveBy: null });
  expect((await prisma.order.findUniqueOrThrow({ where: { id } })).ownDriver).toMatchObject({ name: "Karim" });
});
