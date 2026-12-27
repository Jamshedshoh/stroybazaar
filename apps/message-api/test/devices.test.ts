import { prisma, type User } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { ProviderError } from "../src/providers/types";
import { bearer, fakePush, http, KEY, pushSent, resetDatabase } from "./helpers";

let alice: User;
let bob: User;
let aliceToken: string;
let bobToken: string;

beforeEach(async () => {
  await resetDatabase();
  alice = await prisma.user.create({ data: { phone: "+992925550101" } });
  bob = await prisma.user.create({ data: { phone: "+992925550102" } });
  aliceToken = (await signAccessToken(alice.id, alice.tokenVersion)).token;
  bobToken = (await signAccessToken(bob.id, bob.tokenVersion)).token;
});

const device = (deviceId: string, overrides: Record<string, unknown> = {}) => ({
  deviceId,
  app: "buyer",
  platform: "android",
  pushToken: "ExponentPushToken[abc]",
  appVersion: "1.0.0",
  ...overrides,
});

const pushTo = (to: Record<string, unknown>) =>
  http().post("/v1/messages").set(KEY).send({ channel: "push", to, purpose: "test", title: "StroyBazaar", text: "Your order is ready" });

describe("devices", () => {
  it("records a device for the signed-in account and moves it when someone else signs in on it", async () => {
    const res = await http().post("/v1/devices").set(bearer(aliceToken)).send(device("dev-0001-abcdefgh")).expect(200);
    expect(res.body).toEqual({ deviceId: "dev-0001-abcdefgh" });
    expect(await prisma.device.findUniqueOrThrow({ where: { deviceId: "dev-0001-abcdefgh" } })).toMatchObject({
      userId: alice.id,
      app: "buyer",
      platform: "android",
      pushToken: "ExponentPushToken[abc]",
      tokenVersion: 0,
    });
    await http().post("/v1/devices").set(bearer(bobToken)).send(device("dev-0001-abcdefgh")).expect(200);
    expect(await prisma.device.findUniqueOrThrow({ where: { deviceId: "dev-0001-abcdefgh" } })).toMatchObject({ userId: bob.id });
    await http().delete("/v1/devices/dev-0001-abcdefgh").set(bearer(aliceToken)).expect(404);
    await http().delete("/v1/devices/dev-0001-abcdefgh").set(bearer(bobToken)).expect(204);
    expect(await prisma.device.count()).toBe(0);
  });

  it("needs a sign-in and a real Expo push address", async () => {
    await http().post("/v1/devices").send(device("dev-0002-abcdefgh")).expect(401);
    await http().post("/v1/devices").set(bearer(aliceToken)).send({ ...device("dev-0002-abcdefgh"), pushToken: "nope" }).expect(422);
    await http().post("/v1/devices").set(bearer(aliceToken)).send(device("short")).expect(422);
    await http().delete("/v1/devices/dev-0002-abcdefgh").expect(401);
  });

  it("drops an older device with the same push address, so the last account signed in on the phone gets its pushes", async () => {
    await http().post("/v1/devices").set(bearer(aliceToken)).send(device("dev-0003-abcdefgh")).expect(200);
    // The app was reinstalled: a new device id, the same push address.
    await http().post("/v1/devices").set(bearer(bobToken)).send(device("dev-0004-abcdefgh")).expect(200);
    expect(await prisma.device.findMany({ select: { deviceId: true, userId: true } })).toEqual([{ deviceId: "dev-0004-abcdefgh", userId: bob.id }]);
  });

  it("pushes to every current device of the user", async () => {
    await http().post("/v1/devices").set(bearer(aliceToken)).send(device("dev-0005-abcdefgh")).expect(200);
    await http()
      .post("/v1/devices")
      .set(bearer(aliceToken))
      .send(device("dev-0006-abcdefgh", { app: "supplier", platform: "ios", pushToken: "ExponentPushToken[def]" }))
      .expect(200);

    const all = await pushTo({ userId: alice.id }).expect(201);
    expect(all.body.messages).toEqual([
      expect.objectContaining({ channel: "push", status: "sent", recipient: "dev-0005-abcdefgh" }),
      expect.objectContaining({ channel: "push", status: "sent", recipient: "dev-0006-abcdefgh" }),
    ]);
    expect(pushSent.map((p) => p.pushToken).sort()).toEqual(["ExponentPushToken[abc]", "ExponentPushToken[def]"]);
    const row = await prisma.message.findFirstOrThrow({ where: { recipient: "dev-0005-abcdefgh" } });
    expect(row).toMatchObject({ title: "StroyBazaar", text: "Your order is ready", userId: alice.id, caller: "auth-api" });
    expect(Number(row.cost)).toBe(0);

    const supplier = await pushTo({ userId: alice.id, app: "supplier" }).expect(201);
    expect(supplier.body.messages).toEqual([expect.objectContaining({ recipient: "dev-0006-abcdefgh" })]);
  });

  it("skips devices recorded before the account's sessions were ended", async () => {
    await http().post("/v1/devices").set(bearer(aliceToken)).send(device("dev-0007-abcdefgh")).expect(200);
    await prisma.user.update({ where: { id: alice.id }, data: { tokenVersion: 1 } });
    const res = await pushTo({ userId: alice.id }).expect(422);
    expect(res.body.code).toBe("NO_DEVICES");
    expect(pushSent).toEqual([]);
  });

  it("answers NO_DEVICES for an account with no phone, or no account", async () => {
    expect((await pushTo({ userId: alice.id }).expect(422)).body.code).toBe("NO_DEVICES");
    expect((await pushTo({ userId: "nobody" }).expect(422)).body.code).toBe("NO_DEVICES");
  });

  it("delivers to the live device and drops the dead one", async () => {
    await http().post("/v1/devices").set(bearer(aliceToken)).send(device("dev-0008-abcdefgh")).expect(200);
    await http()
      .post("/v1/devices")
      .set(bearer(aliceToken))
      .send(device("dev-0009-abcdefgh", { pushToken: "ExponentPushToken[def]" }))
      .expect(200);
    fakePush.failFor.set("ExponentPushToken[abc]", new ProviderError("DeviceNotRegistered", "gone", false));

    const res = await pushTo({ userId: alice.id }).expect(201);
    expect(res.body.messages.map((m: { status: string }) => m.status)).toEqual(["failed", "sent"]);
    expect(await prisma.device.findMany({ where: { userId: alice.id }, select: { deviceId: true } })).toEqual([{ deviceId: "dev-0009-abcdefgh" }]);
  });

  it("answers NOT_SENT when every device fails", async () => {
    await http().post("/v1/devices").set(bearer(aliceToken)).send(device("dev-0010-abcdefgh")).expect(200);
    fakePush.nextError = new ProviderError("DeviceNotRegistered", "gone", false);
    const res = await pushTo({ userId: alice.id }).expect(502);
    expect(res.body).toMatchObject({ code: "NOT_SENT", details: { retriable: false } });
  });
});
