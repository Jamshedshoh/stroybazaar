import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, emailed, http, lastCodeFor, resetDatabase, seedAccounts, sent, setPassword } from "./helpers";

const BUYER = "+992925550101";
const STAFF = "+992900000001";
const PASSWORD = "Cement-yard-2026";

const passwordLogin = (phone: string, password: string, app = "buyer") =>
  http().post("/v1/auth/password/login").send({ phone, password, app });

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
});

describe("phone + password sign-in", () => {
  it("signs in with phone and password, no SMS", async () => {
    await setPassword(BUYER, PASSWORD);
    const res = await passwordLogin(BUYER, PASSWORD).expect(200);
    expect(res.body).toMatchObject({ tokenType: "Bearer", user: { phone: BUYER } });
    expect(sent).toEqual([]);
  });

  it("wrong password and unknown phone get the same 401", async () => {
    await setPassword(BUYER, PASSWORD);
    const wrong = await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    const unknown = await passwordLogin("+992925559999", PASSWORD).expect(401);
    expect(wrong.body).toEqual({ code: "INVALID_CREDENTIALS", message: "Phone or password is incorrect." });
    expect(unknown.body).toEqual(wrong.body);
  });

  it("no password yet → 409 PASSWORD_NOT_SET", async () => {
    const res = await passwordLogin(BUYER, PASSWORD).expect(409);
    expect(res.body.code).toBe("PASSWORD_NOT_SET");
  });

  it("supplier app refuses non-staff after the password", async () => {
    await setPassword(BUYER, PASSWORD);
    expect((await passwordLogin(BUYER, PASSWORD, "supplier").expect(403)).body.code).toBe("NO_SUPPLIER");
    await setPassword(STAFF, PASSWORD);
    await passwordLogin(STAFF, PASSWORD, "supplier").expect(200);
  });
});

describe("lockout", () => {
  beforeEach(() => setPassword(BUYER, PASSWORD));

  it("five wrong passwords lock for 15 minutes", async () => {
    for (let i = 0; i < 5; i++) await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    const res = await passwordLogin(BUYER, PASSWORD).expect(429);
    expect(res.body.code).toBe("ACCOUNT_LOCKED");
    expect(res.body.details.retryAfter).toBeGreaterThan(0);
    expect(res.body.details.retryAfter).toBeLessThanOrEqual(900);
  });

  it("locked accounts get 429 even with the right password", async () => {
    for (let i = 0; i < 5; i++) await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    const right = await passwordLogin(BUYER, PASSWORD).expect(429);
    const wrong = await passwordLogin(BUYER, "Not-the-password-1").expect(429);
    expect(wrong.body.code).toBe(right.body.code);
    expect(wrong.body.message).toBe(right.body.message);
  });

  it("parallel guesses can't get past the lockout", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => passwordLogin(BUYER, "Not-the-password-1")));
    const statuses = results.map((res) => res.status).sort();
    expect(statuses.filter((status) => status === 401)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(5);
    await passwordLogin(BUYER, PASSWORD).expect(429);
  });

  it("a success clears the count", async () => {
    for (let i = 0; i < 4; i++) await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    await passwordLogin(BUYER, PASSWORD).expect(200);
    for (let i = 0; i < 4; i++) await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    await passwordLogin(BUYER, PASSWORD).expect(200);
  });

  it("the lock ends after 15 minutes", async () => {
    for (let i = 0; i < 5; i++) await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    await prisma.user.update({ where: { phone: BUYER }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    await passwordLogin(BUYER, PASSWORD).expect(200);
  });

  it("email sign-in counts toward the lockout", async () => {
    await prisma.user.update({ where: { phone: BUYER }, data: { email: "ali@example.com" } });
    for (let i = 0; i < 5; i++) {
      await http().post("/v1/auth/email/request").send({ email: "ali@example.com", password: "Not-the-password-1" }).expect(401);
    }
    await passwordLogin(BUYER, PASSWORD).expect(429);
    await http().post("/v1/auth/email/request").send({ email: "ali@example.com", password: PASSWORD }).expect(429);
  });
});

describe("forgot password", () => {
  const resetRequest = (body: object) => http().post("/v1/auth/password/reset/request").send({ app: "buyer", ...body });
  const NEW_PASSWORD = "Brand-new-pass-7";

  it("reset by email when the account has one, else by SMS", async () => {
    await setPassword(BUYER, PASSWORD);
    const bySms = await resetRequest({ phone: BUYER }).expect(200);
    expect(bySms.body).toEqual({ sent: true, expiresIn: 300, channel: "sms", to: "+992*****0101" });
    expect(sent).toHaveLength(1);

    await prisma.user.update({ where: { phone: BUYER }, data: { email: "ali@example.com" } });
    const byEmail = await resetRequest({ phone: BUYER }).expect(200);
    expect(byEmail.body).toMatchObject({ channel: "email", to: "a***@example.com" });
    expect(sent).toHaveLength(1);
    expect(emailed.at(-1)?.to).toBe("ali@example.com");
    // Asking by email works too.
    expect((await resetRequest({ email: "ali@example.com" }).expect(200)).body.channel).toBe("email");
  });

  it("refuses unknown accounts and other apps, sending nothing", async () => {
    expect((await resetRequest({ phone: "+992925559999" }).expect(404)).body.code).toBe("NO_ACCOUNT");
    expect((await resetRequest({ phone: BUYER, app: "supplier" }).expect(403)).body.code).toBe("NO_SUPPLIER");
    await resetRequest({}).expect(422);
    await resetRequest({ phone: BUYER, email: "ali@example.com" }).expect(422);
    expect(sent).toEqual([]);
  });

  it("reset ends other sessions and clears the lockout", async () => {
    await setPassword(BUYER, PASSWORD);
    const { body: before } = await passwordLogin(BUYER, PASSWORD).expect(200);
    for (let i = 0; i < 5; i++) await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    await passwordLogin(BUYER, PASSWORD).expect(429);

    await resetRequest({ phone: BUYER }).expect(200);
    const done = await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastCodeFor(BUYER), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    expect(done.body.user.phone).toBe(BUYER);
    await http().post("/v1/auth/refresh").set(bearer(before.token)).expect(401);
    await http().post("/v1/auth/refresh").set(bearer(done.body.token)).expect(200);
    await passwordLogin(BUYER, NEW_PASSWORD).expect(200);
    await passwordLogin(BUYER, PASSWORD).expect(401);
  });

  it("refuses a weak new password", async () => {
    await resetRequest({ phone: BUYER }).expect(200);
    const res = await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastCodeFor(BUYER), password: "short", app: "buyer" })
      .expect(422);
    expect(res.body.code).toBe("WEAK_PASSWORD");
  });

  it("a reset code from another account doesn't work", async () => {
    await resetRequest({ phone: BUYER }).expect(200);
    const code = lastCodeFor(BUYER);
    const res = await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: STAFF, code, password: NEW_PASSWORD, app: "buyer" })
      .expect(401);
    expect(res.body.code).toBe("OTP_INVALID");
  });
});

describe("signed-in password and sessions", () => {
  const NEW_PASSWORD = "Brand-new-pass-7";
  let token: string;

  beforeEach(async () => {
    await setPassword(BUYER, PASSWORD);
    token = (await passwordLogin(BUYER, PASSWORD).expect(200)).body.token;
  });

  it("change password needs the current one and signs out other devices", async () => {
    const other = (await passwordLogin(BUYER, PASSWORD).expect(200)).body.token;
    const change = (body: object) => http().post("/v1/auth/password/change").set(bearer(token)).send(body);
    expect((await change({ currentPassword: "Not-the-password-1", newPassword: NEW_PASSWORD }).expect(401)).body.code).toBe(
      "INVALID_CREDENTIALS",
    );
    expect((await change({ currentPassword: PASSWORD, newPassword: "short" }).expect(422)).body.code).toBe("WEAK_PASSWORD");
    const res = await change({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(200);
    await http().post("/v1/auth/refresh").set(bearer(other)).expect(401);
    await http().post("/v1/auth/refresh").set(bearer(res.body.token)).expect(200);
    await passwordLogin(BUYER, NEW_PASSWORD).expect(200);
  });

  it("logout ends every session", async () => {
    const other = (await passwordLogin(BUYER, PASSWORD).expect(200)).body.token;
    await http().post("/v1/auth/logout").set(bearer(token)).expect(204);
    await http().post("/v1/auth/refresh").set(bearer(token)).expect(401);
    await http().post("/v1/auth/refresh").set(bearer(other)).expect(401);
    await passwordLogin(BUYER, PASSWORD).expect(200);
  });

  it("refresh returns a new token with a later expiry", async () => {
    const first = await passwordLogin(BUYER, PASSWORD).expect(200);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const res = await http().post("/v1/auth/refresh").set(bearer(first.body.token)).expect(200);
    expect(res.body).toMatchObject({ tokenType: "Bearer", user: { phone: BUYER } });
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(new Date(first.body.expiresAt).getTime());
    expect(res.body.token).not.toBe(first.body.token);
    // Renewing is not a login.
    expect(await prisma.login.count()).toBe(2);
  });

  it("refresh after logout is refused", async () => {
    await http().post("/v1/auth/logout").set(bearer(token)).expect(204);
    await http().post("/v1/auth/refresh").set(bearer(token)).expect(401);
  });

  it("an account without a password is told to set one, not that it's wrong", async () => {
    const { id } = await prisma.user.findUniqueOrThrow({ where: { phone: STAFF } });
    await prisma.user.update({ where: { id }, data: { passwordHash: null } });
    const { token: old } = await signAccessToken(id);
    const res = await http().post("/v1/auth/password/change").set(bearer(old)).send({ currentPassword: "anything", newPassword: NEW_PASSWORD }).expect(409);
    expect(res.body.code).toBe("PASSWORD_NOT_SET");
  });

  it("these need a signed-in account", async () => {
    await http().post("/v1/auth/refresh").expect(401);
    await http().post("/v1/auth/logout").expect(401);
    await http().post("/v1/auth/password/change").send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(401);
  });
});
