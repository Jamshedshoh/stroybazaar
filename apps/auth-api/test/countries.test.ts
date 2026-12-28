import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, http, lastCodeFor, resetDatabase, seedAccounts, sent, setPassword, setSwitches, TEST_PASSWORD } from "./helpers";

const UZBEK = "+998901234567";

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
});

/** A session for the account with this phone, made directly (as auth-api would after a sign-in). */
async function sessionFor(phone: string) {
  const user = (await prisma.user.findUnique({ where: { phone } })) ?? (await prisma.user.create({ data: { phone } }));
  return (await signAccessToken(user.id, user.tokenVersion)).token;
}

describe("sessions and the allowed countries", () => {
  it("turning a country off signs its people out, and back on lets them in", async () => {
    await setSwitches({ countries: ["tj", "uz"] });
    const token = await sessionFor(UZBEK);
    await http().get("/v1/auth/telegram").set(bearer(token)).expect(200);
    await setSwitches({ countries: ["tj"] });
    const out = await http().get("/v1/auth/telegram").set(bearer(token)).expect(401);
    expect(out.body.code).toBe("UNAUTHORIZED");
    await setSwitches({ countries: ["tj", "uz"] });
    await http().get("/v1/auth/telegram").set(bearer(token)).expect(200);
  });

  it("renewal is refused while the country is off", async () => {
    await setSwitches({ countries: ["tj", "uz"] });
    const token = await sessionFor(UZBEK);
    await setSwitches({ countries: ["tj"] });
    await http().post("/v1/auth/refresh").set(bearer(token)).expect(401);
  });

  it("Tajik accounts are untouched by the list", async () => {
    const token = await sessionFor("+992925550101");
    await http().get("/v1/auth/telegram").set(bearer(token)).expect(200);
    await setSwitches({ countries: [] });
    await http().post("/v1/auth/refresh").set(bearer(token)).expect(200);
  });
});

describe("numbers from countries that are off", () => {
  const routes: [string, Record<string, unknown>][] = [
    ["/v1/auth/signup/request", {}],
    ["/v1/auth/signup/confirm", { code: "123456", password: TEST_PASSWORD }],
    ["/v1/auth/otp/request", { app: "buyer" }],
    ["/v1/auth/otp/verify", { code: "123456", app: "buyer" }],
    ["/v1/auth/password/login", { password: TEST_PASSWORD, app: "buyer" }],
    ["/v1/auth/password/reset/request", { app: "buyer" }],
    ["/v1/auth/password/reset/confirm", { code: "123456", password: TEST_PASSWORD, app: "buyer" }],
  ];

  it("a number from a country that's off is refused everywhere, and nothing is sent", async () => {
    for (const [path, body] of routes) {
      const res = await http().post(path).send({ phone: UZBEK, ...body });
      expect([path, res.status, res.body.code, res.body.details]).toEqual([path, 403, "COUNTRY_NOT_ALLOWED", { country: "uz" }]);
    }
    expect(sent).toEqual([]);
  });

  it("once Uzbekistan is on, an Uzbek number signs up and signs in", async () => {
    await setSwitches({ countries: ["tj", "uz"] });
    await http().post("/v1/auth/signup/request").send({ phone: UZBEK }).expect(200);
    await http().post("/v1/auth/signup/confirm").send({ phone: UZBEK, code: lastCodeFor(UZBEK), password: TEST_PASSWORD }).expect(200);
    const login = await http().post("/v1/auth/password/login").send({ phone: UZBEK, password: TEST_PASSWORD, app: "buyer" }).expect(200);
    expect(login.body.token).toEqual(expect.any(String));
  });

  it("a US number is refused while Canada is on", async () => {
    await setSwitches({ countries: ["tj", "ca"] });
    const us = await http().post("/v1/auth/signup/request").send({ phone: "+12125550101" }).expect(403);
    expect(us.body).toMatchObject({ code: "COUNTRY_NOT_ALLOWED", details: { country: null } });
    await http().post("/v1/auth/signup/request").send({ phone: "+14165550101" }).expect(200);
  });

  it("Russian and Kazakh numbers are told apart", async () => {
    await setSwitches({ countries: ["tj", "kz"] });
    await http().post("/v1/auth/signup/request").send({ phone: "+77012345678" }).expect(200);
    const ru = await http().post("/v1/auth/signup/request").send({ phone: "+79123456789" }).expect(403);
    expect(ru.body).toMatchObject({ code: "COUNTRY_NOT_ALLOWED", details: { country: "ru" } });
  });

  it("a Tajik number with a digit missing is incomplete, not foreign", async () => {
    const res = await http().post("/v1/auth/signup/request").send({ phone: "+99292555010" }).expect(422);
    expect(res.body).toMatchObject({ code: "PHONE_INCOMPLETE", details: { country: "tj" } });
  });

  it("a sign-in code entered after the country was turned off doesn't sign in", async () => {
    await setSwitches({ signInCode: true, countries: ["tj", "uz"] });
    await prisma.user.create({ data: { phone: UZBEK, phoneVerifiedAt: new Date() } });
    await setPassword(UZBEK, TEST_PASSWORD);
    const login = await http().post("/v1/auth/password/login").send({ phone: UZBEK, password: TEST_PASSWORD, app: "buyer" }).expect(200);
    expect(login.body.challengeToken).toEqual(expect.any(String));
    await setSwitches({ countries: ["tj"] });
    const res = await http()
      .post("/v1/auth/password/login/verify")
      .send({ challengeToken: login.body.challengeToken, code: lastCodeFor(UZBEK) })
      .expect(403);
    expect(res.body).toMatchObject({ code: "COUNTRY_NOT_ALLOWED", details: { country: "uz" } });
  });

  it("a pick after the country was turned off sends nothing", async () => {
    await setSwitches({ countries: ["tj", "uz"] });
    // Verified, so the code doesn't prove the phone and the choice is offered.
    const user = await prisma.user.create({ data: { phone: UZBEK, phoneVerifiedAt: new Date() } });
    await setPassword(UZBEK, TEST_PASSWORD);
    await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: "777", name: "U", language: "en" } });
    const res = await http().post("/v1/auth/password/login").send({ phone: UZBEK, password: TEST_PASSWORD, app: "buyer" }).expect(200);
    await setSwitches({ countries: ["tj"] });
    await http().post("/v1/auth/password/login/resend").send({ challengeToken: res.body.challengeToken, channel: "sms" }).expect(403);
    expect(res.body.channel).toBeNull();
    expect(sent).toEqual([]);
  });

  it("GET /auth/countries lists the allowed countries, Tajikistan always", async () => {
    expect((await http().get("/v1/auth/countries").expect(200)).body).toEqual({ countries: ["tj"] });
    await setSwitches({ countries: ["uz"] });
    expect((await http().get("/v1/auth/countries").expect(200)).body).toEqual({ countries: ["tj", "uz"] });
  });
});
