import { prisma } from "@stroybazaar/db";
import { verifyAccessToken } from "@stroybazaar/server";
import SwaggerParser from "@apidevtools/swagger-parser";
import type { OpenAPI } from "openapi-types";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { http, lastCodeFor, login, resetDatabase, seedAccounts, verify } from "./helpers";
import request from "supertest";

let world: Awaited<ReturnType<typeof seedAccounts>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedAccounts();
});

describe("auth", () => {
  const phone = "+992925559999";

  it("logs in with an SMS code and creates a buyer", async () => {
    const { token, user } = await login(phone);
    expect(user).toMatchObject({ phone, email: null, role: "buyer", language: "ru", name: null, supplierIds: [] });
    // The token is the one every other API accepts.
    expect(await verifyAccessToken(token)).toEqual({ userId: user.id, tv: 0 });
  });

  it("returns staff's suppliers with the login", async () => {
    const { user } = await login("+992900000001", "supplier");
    expect(user).toMatchObject({ supplierIds: [world.supplier.id] });
  });

  it("records each login with the app it came from", async () => {
    await login(phone);
    await login(phone, "buyer");
    const user = await prisma.user.findUniqueOrThrow({
      where: { phone },
      include: { logins: { orderBy: { createdAt: "asc" } } },
    });
    expect(user.logins.map((l) => l.app)).toEqual(["buyer", "buyer"]);
    expect(user.lastLoginAt).toEqual(user.logins[1]!.createdAt);
  });

  it("lets supplier staff into the supplier app and refuses everyone else", async () => {
    await login("+992900000001", "supplier");
    const staff = await prisma.user.findUniqueOrThrow({ where: { phone: "+992900000001" }, include: { logins: true } });
    expect(staff.logins.map((l) => l.app)).toEqual(["supplier"]);

    const before = await prisma.login.count();
    const buyer = await verify("+992925550101", "supplier");
    expect(buyer.status).toBe(403);
    expect(buyer.body.code).toBe("NO_SUPPLIER");
    expect(buyer.body.token).toBeUndefined();

    // An unknown number gets no account from a supplier-app login.
    const stranger = await verify(phone, "supplier");
    expect(stranger.body.code).toBe("NO_SUPPLIER");
    expect(await prisma.user.count({ where: { phone } })).toBe(0);
    expect(await prisma.login.count()).toBe(before);
  });

  it("lets only moderators into the admin app", async () => {
    await login("+992900000009", "admin");
    const before = await prisma.login.count();
    const buyer = await verify("+992925550101", "admin");
    expect(buyer.status).toBe(403);
    expect(buyer.body.code).toBe("NOT_A_MODERATOR");
    const stranger = await verify(phone, "admin");
    expect(stranger.body.code).toBe("NOT_A_MODERATOR");
    expect(await prisma.user.count({ where: { phone } })).toBe(0);
    expect(await prisma.login.count()).toBe(before);
  });

  it("lets staff and moderators log into the buyer site too", async () => {
    await login("+992900000001", "buyer");
    await login("+992900000009", "buyer");
    expect(await prisma.login.count({ where: { app: "buyer", user: { phone: { in: ["+992900000001", "+992900000009"] } } } })).toBe(2);
  });

  it("rejects a wrong code, then a reused code", async () => {
    await http().post("/v1/auth/otp/request").send({ phone }).expect(200);
    const code = lastCodeFor(phone);
    const wrong = await http()
      .post("/v1/auth/otp/verify")
      .send({ phone, code: code === "111111" ? "222222" : "111111" })
      .expect(401);
    expect(wrong.body.code).toBe("OTP_INVALID");

    await http().post("/v1/auth/otp/verify").send({ phone, code }).expect(200);
    const reused = await http().post("/v1/auth/otp/verify").send({ phone, code }).expect(401);
    expect(reused.body).toMatchObject({ code: "OTP_INVALID" });
  });

  it("locks a code after too many wrong attempts", async () => {
    await http().post("/v1/auth/otp/request").send({ phone }).expect(200);
    const code = lastCodeFor(phone);
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) await http().post("/v1/auth/otp/verify").send({ phone, code: wrong }).expect(401);
    await http().post("/v1/auth/otp/verify").send({ phone, code }).expect(401);
  });

  it("throttles SMS per phone without revealing it", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await http().post("/v1/auth/otp/request").send({ phone }).expect(200);
      expect(res.body).toEqual({ sent: true, expiresIn: 300 });
    }
    expect(await prisma.otpCode.count({ where: { target: phone } })).toBe(3);
  });

  it("validates the phone format", async () => {
    const res = await http().post("/v1/auth/otp/request").send({ phone: "12345" }).expect(422);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("limits code requests per IP", async () => {
    const limited = request(createApp({ otpRateLimit: 2, sms: { send: async () => {} } }));
    await limited.post("/v1/auth/otp/request").send({ phone }).expect(200);
    await limited.post("/v1/auth/otp/request").send({ phone }).expect(200);
    const res = await limited.post("/v1/auth/otp/request").send({ phone }).expect(429);
    expect(res.body.code).toBe("TOO_MANY_REQUESTS");
  });
});

describe("server", () => {
  it("reports its health", async () => {
    await http().get("/health").expect(200, { status: "ok", service: "auth-api" });
  });

  it("serves a valid OpenAPI document with only the sign-in routes", async () => {
    const res = await http().get("/openapi.json").expect(200);
    await expect(SwaggerParser.validate(structuredClone(res.body) as OpenAPI.Document)).resolves.toBeTruthy();
    expect(Object.keys(res.body.paths).sort()).toEqual([
      "/auth/email/link/confirm",
      "/auth/email/link/request",
      "/auth/email/request",
      "/auth/email/verify",
      "/auth/otp/request",
      "/auth/otp/verify",
      "/auth/password/login",
      "/auth/signup/confirm",
      "/auth/signup/request",
    ]);
  });

  it("lets the Expo web builds call it from the browser", async () => {
    const res = await http().options("/v1/auth/otp/request").set("Origin", "http://localhost:8082").set("Access-Control-Request-Method", "POST");
    expect(res.headers["access-control-allow-origin"]).toBeTruthy();
  });
});
