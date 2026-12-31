import { stroyporter } from "@stroybazaar/delivery-db";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, driver, http, person, PNG, resetDatabase, size } from "./helpers";

let sizeId: string;
let otherSizeId: string;
let me: Awaited<ReturnType<typeof person>>;

const upload = async (token: string, file = PNG, name = "photo.png") => http().post("/v1/photos").set(bearer(token)).attach("file", file, name);
const photoOf = async (token: string) => (await upload(token)).body.id as string;
const put = (token: string, body: object) => http().put("/v1/driver").set(bearer(token)).send(body);
const application = async (token: string) => ({
  name: "Ali", sizeId, capacityKg: 1200, plate: "1234 AB 01", cities: ["dushanbe"], licencePhotoId: await photoOf(token), vehiclePhotoId: await photoOf(token),
});

beforeEach(async () => {
  await resetDatabase();
  sizeId = (await size("Small truck", 1500)).id;
  otherSizeId = (await size("Large truck", 5000)).id;
  me = await person();
});

describe("applying", () => {
  it("is open to any account and waits for an admin", async () => {
    expect((await http().get("/v1/driver").set(bearer(me.token)).expect(200)).body).toEqual({ driver: null });
    const res = await put(me.token, await application(me.token)).expect(200);
    expect(res.body.driver).toMatchObject({ status: "pending", name: "Ali", capacityKg: 1200, plate: "1234 AB 01", cities: ["dushanbe"] });
  });

  it("needs a sign-in", async () => {
    await http().get("/v1/driver").expect(401);
  });

  it("refuses a name of spaces, no cities, and more weight than the size takes", async () => {
    const body = await application(me.token);
    await put(me.token, { ...body, name: "   " }).expect(422);
    await put(me.token, { ...body, cities: [] }).expect(422);
    expect((await put(me.token, { ...body, capacityKg: 1501 }).expect(422)).body.code).toBe("CAPACITY_ABOVE_SIZE");
  });

  it("refuses someone else's photo", async () => {
    const other = await person();
    const res = await put(me.token, { ...(await application(me.token)), licencePhotoId: await photoOf(other.token) }).expect(422);
    expect(res.body.code).toBe("UNKNOWN_PHOTO");
  });
});

describe("changing an approved driver", () => {
  const approved = async () => {
    const body = await application(me.token);
    await put(me.token, body).expect(200);
    await stroyporter.driver.update({ where: { userId: me.id }, data: { status: "approved" } });
    return body;
  };

  it("keeps the approval for a new name or city", async () => {
    const body = await approved();
    const res = await put(me.token, { ...body, name: "Ali B.", cities: ["khujand"] }).expect(200);
    expect(res.body.driver.status).toBe("approved");
  });

  it.each(["sizeId", "capacityKg", "plate", "licencePhotoId", "vehiclePhotoId"])("asks again after a new %s", async (field) => {
    const body = await approved();
    const changed = { sizeId: otherSizeId, capacityKg: 900, plate: "9999 XX 01", licencePhotoId: await photoOf(me.token), vehiclePhotoId: await photoOf(me.token) };
    const res = await put(me.token, { ...body, [field]: changed[field as keyof typeof changed] }).expect(200);
    expect(res.body.driver.status).toBe("pending");
  });

  it("lets a rejected driver apply again and clears the reason", async () => {
    const body = await approved();
    await stroyporter.driver.update({ where: { userId: me.id }, data: { status: "rejected", statusReason: "Blurry photo" } });
    expect((await http().get("/v1/driver").set(bearer(me.token))).body.driver).toMatchObject({ status: "rejected", statusReason: "Blurry photo" });
    const res = await put(me.token, body).expect(200);
    expect(res.body.driver).toMatchObject({ status: "pending", statusReason: null });
  });

  it("keeps a suspended driver out", async () => {
    const body = await approved();
    await stroyporter.driver.update({ where: { userId: me.id }, data: { status: "suspended" } });
    expect((await put(me.token, body).expect(403)).body.code).toBe("DRIVER_SUSPENDED");
  });
});

describe("photos", () => {
  it("takes images only, told by their content", async () => {
    expect((await upload(me.token)).status).toBe(201);
    const res = await upload(me.token, Buffer.from("not an image"), "licence.jpg");
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("UNSUPPORTED_IMAGE");
  });

  it("stops at 20 a day", async () => {
    await stroyporter.driverPhoto.createMany({ data: Array.from({ length: 20 }, () => ({ userId: me.id, mime: "image/png", bytes: new Uint8Array(PNG) })) });
    expect((await upload(me.token)).status).toBe(429);
  });

  it("opens for its driver and admins, and nobody else", async () => {
    const d = await driver(sizeId);
    const open = (token: string) => http().get(`/v1/photos/${d.photoId}`).set(bearer(token));
    const res = await open(d.token).expect(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    await open((await person({ role: "admin" })).token).expect(200);
    await open(me.token).expect(404);
    await http().get(`/v1/photos/${d.photoId}`).expect(401);
  });
});
