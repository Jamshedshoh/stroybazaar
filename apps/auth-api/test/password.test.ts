import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase, seedAccounts, sent, setPassword } from "./helpers";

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
