import { prisma } from "@stroybazaar/db";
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
  backPhotoId: await photoOf(token), sidePhotoId: await photoOf(token), cargoPhotoId: await photoOf(token), certificatePhotoId: await photoOf(token),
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
    expect(res.body.driver).toMatchObject({ status: "pending", canTakeLoads: false, vehicle: { status: "pending", inPerson: false }, name: "Ali", capacityKg: 1200, plate: "1234 AB 01", cities: ["dushanbe"] });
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

  it.each(["backPhotoId", "sidePhotoId", "cargoPhotoId", "certificatePhotoId"])("needs %s", async (field) => {
    await put(me.token, { ...(await application(me.token)), [field]: undefined }).expect(422);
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
    await prisma.driver.update({ where: { userId: me.id }, data: { status: "approved", vehicleStatus: "passed", vehicleValidUntil: new Date("2099-01-01") } });
    return body;
  };

  it("keeps the approval for a new name or city", async () => {
    const body = await approved();
    const res = await put(me.token, { ...body, name: "Ali B.", cities: ["khujand"] }).expect(200);
    expect(res.body.driver).toMatchObject({ status: "approved", canTakeLoads: true, vehicle: { status: "passed", validUntil: "2099-01-01" } });
  });

  it.each(["sizeId", "capacityKg", "plate", "vehiclePhotoId", "backPhotoId", "sidePhotoId", "cargoPhotoId", "certificatePhotoId"])(
    "tests the vehicle again after a new %s, and the driver stays approved",
    async (field) => {
      const body = await approved();
      const changed = { sizeId: otherSizeId, capacityKg: 900, plate: "9999 XX 01" }[field] ?? (await photoOf(me.token));
      const res = await put(me.token, { ...body, [field]: changed }).expect(200);
      expect(res.body.driver).toMatchObject({ status: "approved", canTakeLoads: false, vehicle: { status: "pending", validUntil: null } });
    },
  );

  it("checks the driver again after a new licence, and the vehicle stays passed", async () => {
    const body = await approved();
    const res = await put(me.token, { ...body, licencePhotoId: await photoOf(me.token) }).expect(200);
    expect(res.body.driver).toMatchObject({ status: "pending", canTakeLoads: false, vehicle: { status: "passed" } });
  });

  it("lets a failed vehicle be sent again, and one called in person stays called", async () => {
    const body = await approved();
    const set = (data: object) => prisma.driver.update({ where: { userId: me.id }, data });
    await set({ vehicleStatus: "failed", vehicleNote: "Bald tyres" });
    expect((await put(me.token, body).expect(200)).body.driver.vehicle).toMatchObject({ status: "pending", note: null, inPerson: false });
    await set({ vehicleInPerson: true, vehicleNote: "Monday, gate 3" });
    expect((await put(me.token, { ...body, plate: "9999 XX 01" }).expect(200)).body.driver.vehicle).toMatchObject({ status: "pending", note: "Monday, gate 3", inPerson: true });
  });

  it("doesn't carry a passed in-person test over to another vehicle", async () => {
    const body = await approved();
    await prisma.driver.update({ where: { userId: me.id }, data: { vehicleInPerson: true } });
    expect((await put(me.token, { ...body, plate: "9999 XX 01" }).expect(200)).body.driver.vehicle).toMatchObject({ status: "pending", inPerson: false });
  });

  it("lets a rejected driver apply again and clears the reason", async () => {
    const body = await approved();
    await prisma.driver.update({ where: { userId: me.id }, data: { status: "rejected", statusReason: "Blurry photo" } });
    expect((await http().get("/v1/driver").set(bearer(me.token))).body.driver).toMatchObject({ status: "rejected", statusReason: "Blurry photo" });
    const res = await put(me.token, body).expect(200);
    expect(res.body.driver).toMatchObject({ status: "pending", statusReason: null });
  });

  it("keeps a suspended driver out", async () => {
    const body = await approved();
    await prisma.driver.update({ where: { userId: me.id }, data: { status: "suspended" } });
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
    await prisma.driverPhoto.createMany({ data: Array.from({ length: 20 }, () => ({ userId: me.id, mime: "image/png", bytes: new Uint8Array(PNG) })) });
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
