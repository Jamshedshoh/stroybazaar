import { stroyporter } from "@stroybazaar/delivery-db";
import { beforeEach, describe, expect, it } from "vitest";
import { assigned, bearer, http, market, person, step, type Market } from "./helpers";

let m: Market;
let ids: { orderId: string; loadId: string };
beforeEach(async () => {
  m = await market();
  ids = await assigned(m);
});
const finish = async () => {
  await step(ids.loadId, m.a.token, "picked-up").expect(200);
  await step(ids.loadId, m.a.token, "delivered").expect(200);
};
const supplierRates = (body: object = { stars: 5 }) => http().post(`/v1/supplier/loads/${ids.loadId}/rating`).set(bearer(m.yard.staff.token)).send(body);
const buyerRates = (body: object = { stars: 4 }, token = m.buyer.token) => http().post(`/v1/buyer/orders/${ids.orderId}/rating`).set(bearer(token)).send(body);

describe("rating the driver", () => {
  it("is open to both sides once each after delivery", async () => {
    await finish();
    await supplierRates({ stars: 5, comment: "Careful" }).expect(201);
    await buyerRates().expect(201);
    expect((await supplierRates().expect(409)).body.code).toBe("ALREADY_RATED");
    const own = await http().get("/v1/my-ratings").set(bearer(m.a.token)).expect(200);
    expect(own.body).toMatchObject({ average: 4.5, count: 2 });
    expect(own.body.ratings.map((r: { comment: string | null }) => r.comment)).toContain("Careful");
  });

  it("isn't open before delivery or after 30 days", async () => {
    expect((await supplierRates().expect(409)).body.code).toBe("NOT_RATEABLE");
    await finish();
    await stroyporter.load.update({ where: { id: ids.loadId }, data: { deliveredAt: new Date(Date.now() - 30 * 86_400_000 - 1000) } });
    expect((await buyerRates().expect(409)).body.code).toBe("NOT_RATEABLE");
  });

  it("takes 1 to 5 whole stars from the people of the order", async () => {
    await finish();
    for (const stars of [0, 6, 4.5]) await buyerRates({ stars }).expect(422);
    await buyerRates({ stars: 5 }, (await person()).token).expect(404);
  });
});
