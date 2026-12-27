import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, lastCodeFor, resetDatabase, seedAccounts, sent, setSwitches } from "./helpers";

const NEW = "+992925557777";
const PASSWORD = "Cement-yard-2026";

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
});

describe("sign-up", () => {
  it("signs up with one SMS and then signs in by password", async () => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200, { codeSent: true, expiresIn: 300 });
    expect(sent).toHaveLength(1);
    const res = await http()
      .post("/v1/auth/signup/confirm")
      .send({ phone: NEW, code: lastCodeFor(NEW), password: PASSWORD, name: "Ali" })
      .expect(200);
    expect(res.body).toMatchObject({ tokenType: "Bearer", user: { phone: NEW, name: "Ali", role: "buyer" } });
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: NEW } });
    expect(user.passwordHash).toMatch(/^scrypt\$/);

    await http().post("/v1/auth/password/login").send({ phone: NEW, password: PASSWORD }).expect(200);
    expect(sent).toHaveLength(1);
  });

  it("registered phones get 409 PHONE_TAKEN and no SMS", async () => {
    const res = await http().post("/v1/auth/signup/request").send({ phone: "+992925550101" }).expect(409);
    expect(res.body.code).toBe("PHONE_TAKEN");
    expect(sent).toEqual([]);
  });

  it("refuses to sign up a number outside Tajikistan, and sends nothing", async () => {
    const res = await http().post("/v1/auth/signup/request").send({ phone: "+79161234567" }).expect(422);
    expect(JSON.stringify(res.body)).toContain("Only Tajik phone numbers (+992) can be used for now");
    expect(sent).toEqual([]);
  });

  it("weak passwords are refused before the code is used", async () => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    const code = lastCodeFor(NEW);
    const weak = await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code, password: "short-1" }).expect(422);
    expect(weak.body).toMatchObject({ code: "WEAK_PASSWORD", details: { reason: "short" } });
    await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code, password: PASSWORD }).expect(200);
  });

  it("a login code can't sign up", async () => {
    await prisma.user.create({ data: { phone: NEW } });
    await http().post("/v1/auth/otp/request").send({ phone: NEW, app: "buyer" }).expect(200);
    const code = lastCodeFor(NEW);
    await prisma.user.delete({ where: { phone: NEW } });
    const res = await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code, password: PASSWORD }).expect(401);
    expect(res.body.code).toBe("OTP_INVALID");
  });
  it("sign-up code off: no SMS, account is unverified and signed in", async () => {
    await setSwitches({ signUpCode: false });
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200, { codeSent: false });
    const res = await http().post("/v1/auth/signup/confirm").send({ phone: NEW, password: PASSWORD }).expect(200);
    expect(res.body.tokenType).toBe("Bearer");
    expect(sent).toEqual([]);
    expect((await prisma.user.findUniqueOrThrow({ where: { phone: NEW } })).phoneVerifiedAt).toBeNull();
  });

  it("sign-up code on: the account is created verified", async () => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: lastCodeFor(NEW), password: PASSWORD }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { phone: NEW } })).phoneVerifiedAt).toBeInstanceOf(Date);
  });

  it("switch turned on between request and confirm: 409 CODE_REQUIRED", async () => {
    await setSwitches({ signUpCode: false });
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    await setSwitches({ signUpCode: true });
    const res = await http().post("/v1/auth/signup/confirm").send({ phone: NEW, password: PASSWORD }).expect(409);
    expect(res.body.code).toBe("CODE_REQUIRED");
    expect(await prisma.user.count({ where: { phone: NEW } })).toBe(0);
  });

  it("sign-up code off: a code sent anyway is ignored", async () => {
    await setSwitches({ signUpCode: false });
    await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: "000000", password: PASSWORD }).expect(200);
  });
});
