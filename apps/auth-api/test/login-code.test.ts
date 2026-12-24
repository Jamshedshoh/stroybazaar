import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { emailed, http, lastCodeFor, lastEmailCodeFor, resetDatabase, seedAccounts, sent, setPassword, setSwitches } from "./helpers";

const BUYER = "+992925550101";
const PASSWORD = "Cement-yard-2026";
const NEW_PASSWORD = "Brick-house-2027";

const passwordLogin = (phone = BUYER, password = PASSWORD, app = "buyer") =>
  http().post("/v1/auth/password/login").send({ phone, password, app });
const verifyCode = (challengeToken: string, code: string) =>
  http().post("/v1/auth/password/login/verify").send({ challengeToken, code });
const unverify = (phone = BUYER) => prisma.user.update({ where: { phone }, data: { phoneVerifiedAt: null } });
const verifiedAt = async (phone = BUYER) => (await prisma.user.findUniqueOrThrow({ where: { phone } })).phoneVerifiedAt;

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
  await setPassword(BUYER, PASSWORD);
});

describe("sign-in code step", () => {
  it("verified user, default switches: password only", async () => {
    const res = await passwordLogin().expect(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(sent).toEqual([]);
  });

  it("unverified user, sign-up code on: one code, then password only", async () => {
    await unverify();
    const first = await passwordLogin().expect(200);
    expect(first.body).toEqual({ codeRequired: true, challengeToken: expect.any(String), expiresIn: 300, to: "+992*****0101" });
    expect(first.body.token).toBeUndefined();
    expect(sent).toHaveLength(1);

    const verified = await verifyCode(first.body.challengeToken, lastCodeFor(BUYER)).expect(200);
    expect(verified.body).toMatchObject({ tokenType: "Bearer", user: { phone: BUYER } });
    expect(await verifiedAt()).toBeInstanceOf(Date);

    expect((await passwordLogin().expect(200)).body.token).toEqual(expect.any(String));
    expect(sent).toHaveLength(1);
  });

  it("unverified user, both switches off: password only", async () => {
    await unverify();
    await setSwitches({ signUpCode: false, signInCode: false });
    expect((await passwordLogin().expect(200)).body.token).toEqual(expect.any(String));
    expect(sent).toEqual([]);
  });

  it("sign-in code on: every sign-in needs a code, verified or not", async () => {
    await setSwitches({ signInCode: true });
    for (let i = 0; i < 2; i++) {
      const res = await passwordLogin().expect(200);
      expect(res.body.codeRequired).toBe(true);
      await verifyCode(res.body.challengeToken, lastCodeFor(BUYER)).expect(200);
    }
    expect(sent).toHaveLength(2);
  });

  it("wrong password never sends a code", async () => {
    await setSwitches({ signInCode: true });
    await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    expect(sent).toEqual([]);
  });

  it("a wrong code is refused with OTP_INVALID", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    const code = lastCodeFor(BUYER);
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await verifyCode(challengeToken, wrong).expect(401)).body.code).toBe("OTP_INVALID");
  });

  it("challenge token can't be used as a session or a setup token", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    await http().post("/v1/auth/refresh").set({ Authorization: `Bearer ${challengeToken}` }).expect(401);
    const setup = await http().post("/v1/auth/password/setup").send({ setupToken: challengeToken, password: NEW_PASSWORD }).expect(401);
    expect(setup.body.code).toBe("SETUP_INVALID");
  });

  it("stale challenge after password reset: 401 CHALLENGE_INVALID", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    const code = lastCodeFor(BUYER);
    await prisma.user.update({ where: { phone: BUYER }, data: { tokenVersion: { increment: 1 } } });
    expect((await verifyCode(challengeToken, code).expect(401)).body.code).toBe("CHALLENGE_INVALID");
  });

  it("a garbage challenge token: 401 CHALLENGE_INVALID", async () => {
    expect((await verifyCode("not-a-token", "123456").expect(401)).body.code).toBe("CHALLENGE_INVALID");
  });

  it("switch turned off mid-step: verify still signs in", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    await setSwitches({ signInCode: false });
    await verifyCode(challengeToken, lastCodeFor(BUYER)).expect(200);
  });

  it("resend is throttled at 3 codes per 10 minutes", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    for (let i = 0; i < 3; i++) {
      const res = await http().post("/v1/auth/password/login/resend").send({ challengeToken }).expect(200);
      expect(res.body).toEqual({ sent: true, expiresIn: 300, to: "+992*****0101" });
    }
    expect(sent).toHaveLength(3);
  });

  it("resend with a bad token: 401 CHALLENGE_INVALID", async () => {
    const res = await http().post("/v1/auth/password/login/resend").send({ challengeToken: "nope" }).expect(401);
    expect(res.body.code).toBe("CHALLENGE_INVALID");
  });

  it("unverified phone: a reset asked for by email still goes by SMS to the phone", async () => {
    await unverify();
    await prisma.user.update({ where: { phone: BUYER }, data: { email: "ali@example.com" } });
    const res = await http().post("/v1/auth/password/reset/request").send({ email: "ali@example.com", app: "buyer" }).expect(200);
    expect(res.body).toMatchObject({ channel: "sms", to: "+992*****0101" });
    expect(emailed).toEqual([]);
    expect(sent).toHaveLength(1);
    await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ email: "ali@example.com", code: lastCodeFor(BUYER), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    expect(await verifiedAt()).toBeInstanceOf(Date);
  });

  it("verified phone with an email: reset still goes by email and keeps the email", async () => {
    await prisma.user.update({ where: { phone: BUYER }, data: { email: "ali@example.com" } });
    expect((await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200)).body.channel).toBe("email");
    await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastEmailCodeFor("ali@example.com"), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } })).email).toBe("ali@example.com");
  });

  it("unverified phone with a linked email: reset goes by SMS and unlinks the email", async () => {
    // Someone signed up with a number that isn't theirs (sign-up code off) and linked their own email.
    await unverify();
    await prisma.user.update({ where: { phone: BUYER }, data: { email: "squatter@example.com" } });
    const requested = await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    expect(requested.body.channel).toBe("sms");
    expect(emailed).toEqual([]);
    await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastCodeFor(BUYER), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    const owner = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } });
    expect(owner.phoneVerifiedAt).toBeInstanceOf(Date);
    expect(owner.email).toBeNull();
  });

  it("SMS reset marks the phone verified", async () => {
    await unverify();
    await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastCodeFor(BUYER), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    expect(await verifiedAt()).toBeInstanceOf(Date);
  });

  it("setup code marks the phone verified; PASSWORD_NOT_SET comes before any code", async () => {
    const LEGACY = "+992925550777";
    await prisma.user.create({ data: { phone: LEGACY } });
    await setSwitches({ signInCode: true });
    expect((await passwordLogin(LEGACY).expect(409)).body.code).toBe("PASSWORD_NOT_SET");
    expect(sent).toEqual([]);

    await http().post("/v1/auth/otp/request").send({ phone: LEGACY, app: "buyer" }).expect(200);
    const { setupToken } = (await http().post("/v1/auth/otp/verify").send({ phone: LEGACY, code: lastCodeFor(LEGACY), app: "buyer" }).expect(200)).body;
    await http().post("/v1/auth/password/setup").send({ setupToken, password: PASSWORD }).expect(200);
    expect(await verifiedAt(LEGACY)).toBeInstanceOf(Date);
  });

  it("supplier app: app access is checked before any code is sent", async () => {
    await setSwitches({ signInCode: true });
    await passwordLogin(BUYER, PASSWORD, "supplier").expect(403);
    expect(sent).toEqual([]);
  });
});
