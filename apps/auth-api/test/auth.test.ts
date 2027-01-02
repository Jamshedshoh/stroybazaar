import { prisma } from "@stroybazaar/db";
import { verifyAccessToken } from "@stroybazaar/server";
import SwaggerParser from "@apidevtools/swagger-parser";
import type { OpenAPI } from "openapi-types";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { SignJWT } from "jose";
import {
  bearer,
  captureTelegram,
  http,
  lastCodeFor,
  login,
  resetDatabase,
  seedAccounts,
  sent,
  setPassword,
  TEST_PASSWORD,
  verify,
  type LoginApp,
} from "./helpers";
import supertest from "supertest";

let world: Awaited<ReturnType<typeof seedAccounts>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedAccounts();
});

describe("first sign-in: code, then a password", () => {
  const buyer = "+992925550101";
  const stranger = "+992925559999";
  const request = (phone: string, app: LoginApp = "buyer") => http().post("/v1/auth/otp/request").send({ phone, app });

  it("codes go only to accounts that can use the app", async () => {
    expect((await request(stranger).expect(404)).body.code).toBe("NO_ACCOUNT");
    expect((await request(buyer, "supplier").expect(403)).body.code).toBe("NO_SUPPLIER");
    expect((await request(buyer, "admin").expect(403)).body.code).toBe("NOT_A_MODERATOR");
    await setPassword(buyer, TEST_PASSWORD);
    expect((await request(buyer).expect(409)).body.code).toBe("PASSWORD_SET");
    expect(sent).toEqual([]);
  });

  it("verify returns a setup token, not a session", async () => {
    const res = await verify(buyer).then((r) => r.ok ? r : Promise.reject(r.body));
    expect(res.body).toEqual({ setupToken: expect.any(String), expiresIn: 600 });
    expect(await verifyAccessToken(res.body.setupToken)).toBeNull();
    await http().post("/v1/auth/password/change").set(bearer(res.body.setupToken)).send({ currentPassword: "Cement-yard-2026", newPassword: "Brand-new-pass-7" }).expect(401);
    expect(await prisma.login.count()).toBe(0);
  });

  it("setting the password signs in and ends code sign-in", async () => {
    const { body } = await verify(buyer);
    const res = await http().post("/v1/auth/password/setup").send({ setupToken: body.setupToken, password: TEST_PASSWORD }).expect(200);
    expect(res.body.user).toMatchObject({ phone: buyer, role: "buyer", supplierIds: [] });
    expect(res.body.user).not.toHaveProperty("email");
    expect(await verifyAccessToken(res.body.token)).toEqual({ userId: res.body.user.id, tv: 0 });
    expect((await request(buyer).expect(409)).body.code).toBe("PASSWORD_SET");
    await http().post("/v1/auth/password/setup").send({ setupToken: body.setupToken, password: TEST_PASSWORD }).expect(409);
  });

  it("refuses a weak password at setup", async () => {
    const { body } = await verify(buyer);
    const res = await http().post("/v1/auth/password/setup").send({ setupToken: body.setupToken, password: "too-short" }).expect(422);
    expect(res.body.code).toBe("WEAK_PASSWORD");
  });

  it("an expired setup token is refused", async () => {
    const { id } = await prisma.user.findUniqueOrThrow({ where: { phone: buyer } });
    const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? "dev-only-insecure-jwt-secret-change-me");
    const expired = await new SignJWT({ typ: "setup", app: "buyer" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(id)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(secret);
    const res = await http().post("/v1/auth/password/setup").send({ setupToken: expired, password: TEST_PASSWORD }).expect(401);
    expect(res.body.code).toBe("SETUP_INVALID");
  });

  it("returns staff's suppliers with the login", async () => {
    const { user } = await login("+992900000001", "supplier");
    expect(user).toMatchObject({ supplierIds: [world.supplier.id] });
  });

  it("records each login with the app it came from", async () => {
    await login(buyer);
    await login(buyer, "buyer");
    const user = await prisma.user.findUniqueOrThrow({
      where: { phone: buyer },
      include: { logins: { orderBy: { createdAt: "asc" } } },
    });
    expect(user.logins.map((l) => l.app)).toEqual(["buyer", "buyer"]);
    expect(user.lastLoginAt).toEqual(user.logins[1]!.createdAt);
  });

  it("lets staff and moderators set up and log into their apps and the buyer site", async () => {
    await login("+992900000001", "supplier");
    await login("+992900000009", "admin");
    await login("+992900000001", "buyer");
    await login("+992900000009", "buyer");
    const apps = await prisma.login.findMany({ select: { app: true }, orderBy: { createdAt: "asc" } });
    expect(apps.map((l) => l.app)).toEqual(["supplier", "admin", "buyer", "buyer"]);
  });

  it("rejects a wrong code, then a reused code", async () => {
    await request(buyer).expect(200);
    const code = lastCodeFor(buyer);
    const wrong = await http()
      .post("/v1/auth/otp/verify")
      .send({ phone: buyer, code: code === "111111" ? "222222" : "111111", app: "buyer" })
      .expect(401);
    expect(wrong.body.code).toBe("OTP_INVALID");

    await http().post("/v1/auth/otp/verify").send({ phone: buyer, code, app: "buyer" }).expect(200);
    const reused = await http().post("/v1/auth/otp/verify").send({ phone: buyer, code, app: "buyer" }).expect(401);
    expect(reused.body).toMatchObject({ code: "OTP_INVALID" });
  });

  it("locks a code after too many wrong attempts", async () => {
    await request(buyer).expect(200);
    const code = lastCodeFor(buyer);
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) await http().post("/v1/auth/otp/verify").send({ phone: buyer, code: wrong, app: "buyer" }).expect(401);
    await http().post("/v1/auth/otp/verify").send({ phone: buyer, code, app: "buyer" }).expect(401);
  });

  it("throttles SMS per phone without revealing it", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(buyer).expect(200);
      expect(res.body).toEqual({ sent: true, expiresIn: 300 });
    }
    expect(await prisma.otpCode.count({ where: { target: buyer } })).toBe(3);
  });

  it("validates the phone format", async () => {
    const res = await request("12345").expect(422);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("limits code requests per IP", async () => {
    const limited = supertest(createApp({ otpRateLimit: 2, sms: { send: async () => {} } }));
    await limited.post("/v1/auth/otp/request").send({ phone: buyer, app: "buyer" }).expect(200);
    await limited.post("/v1/auth/otp/request").send({ phone: buyer, app: "buyer" }).expect(200);
    const res = await limited.post("/v1/auth/otp/request").send({ phone: buyer, app: "buyer" }).expect(429);
    expect(res.body.code).toBe("TOO_MANY_REQUESTS");
  });

  it("password sign-in, renewal and logout don't use up the code limit", async () => {
    const limited = supertest(createApp({ otpRateLimit: 2, loginRateLimit: 100, sms: { send: async () => {} } }));
    await setPassword(buyer, TEST_PASSWORD);
    for (let i = 0; i < 5; i++) {
      const res = await limited.post("/v1/auth/password/login").send({ phone: buyer, password: TEST_PASSWORD }).expect(200);
      await limited.post("/v1/auth/refresh").set(bearer(res.body.token)).expect(200);
    }
    await limited.post("/v1/auth/signup/request").send({ phone: stranger }).expect(200);
    await limited.post("/v1/auth/signup/request").send({ phone: stranger }).expect(200);
    await limited.post("/v1/auth/signup/request").send({ phone: stranger }).expect(429);
  });

  /** Connects the buyer's Telegram, so its sign-ins ask where the code goes. */
  async function connectBuyer() {
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: buyer } });
    await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: "555000111", name: "Ali", language: "en" } });
  }

  it("choosing where the sign-in code goes doesn't use up the code limit", async () => {
    // The websites call auth-api from their servers, so a whole site shares one IP's limits.
    const limited = supertest(createApp({ otpRateLimit: 2, loginRateLimit: 100, sms: { send: async () => {} }, telegram: captureTelegram }));
    await setPassword(buyer, TEST_PASSWORD);
    await connectBuyer();
    for (let i = 0; i < 3; i++) {
      const res = await limited.post("/v1/auth/password/login").send({ phone: buyer, password: TEST_PASSWORD }).expect(200);
      await limited.post("/v1/auth/password/login/resend").send({ challengeToken: res.body.challengeToken, channel: "telegram" }).expect(200);
    }
    await limited.post("/v1/auth/signup/request").send({ phone: stranger }).expect(200);
    await limited.post("/v1/auth/signup/request").send({ phone: stranger }).expect(200);
  });

  it("sending the sign-in code counts toward the login limit", async () => {
    // "/v1/auth/password/login" covers its /resend and /verify too: the login limit keeps them in check.
    const limited = supertest(createApp({ otpRateLimit: 100, loginRateLimit: 2, sms: { send: async () => {} }, telegram: captureTelegram }));
    await setPassword(buyer, TEST_PASSWORD);
    await connectBuyer();
    const res = await limited.post("/v1/auth/password/login").send({ phone: buyer, password: TEST_PASSWORD }).expect(200);
    const resend = () => limited.post("/v1/auth/password/login/resend").send({ challengeToken: res.body.challengeToken, channel: "sms" });
    await resend().expect(200);
    expect((await resend().expect(429)).body.code).toBe("TOO_MANY_REQUESTS");
  });

  it("limits password attempts per IP separately", async () => {
    const limited = supertest(createApp({ otpRateLimit: 100, loginRateLimit: 2, sms: { send: async () => {} } }));
    await limited.post("/v1/auth/password/login").send({ phone: stranger, password: "x" }).expect(401);
    await limited.post("/v1/auth/password/login").send({ phone: stranger, password: "x" }).expect(401);
    expect((await limited.post("/v1/auth/password/login").send({ phone: stranger, password: "x" }).expect(429)).body.code).toBe(
      "TOO_MANY_REQUESTS",
    );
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
      "/auth/countries",
      "/auth/logout",
      "/auth/otp/request",
      "/auth/otp/verify",
      "/auth/password/change",
      "/auth/password/login",
      "/auth/password/login/resend",
      "/auth/password/login/verify",
      "/auth/password/reset/confirm",
      "/auth/password/reset/request",
      "/auth/password/setup",
      "/auth/phone/code",
      "/auth/phone/verify",
      "/auth/refresh",
      "/auth/signup/confirm",
      "/auth/signup/request",
      "/auth/telegram",
      "/auth/telegram/disconnect",
      "/auth/telegram/link",
    ]);
  });

  it("has no email sign-in: sign-in is by phone only", async () => {
    for (const path of ["/v1/auth/email/request", "/v1/auth/email/verify", "/v1/auth/email/link/request", "/v1/auth/email/link/confirm"]) {
      await http().post(path).send({ email: "ali@example.com", password: "Cement-yard-2026" }).expect(404);
    }
  });

  it("lets the Expo web builds call it from the browser", async () => {
    const res = await http().options("/v1/auth/otp/request").set("Origin", "http://localhost:8082").set("Access-Control-Request-Method", "POST");
    expect(res.headers["access-control-allow-origin"]).toBeTruthy();
  });
});
