import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import { passwordProblem } from "@stroybazaar/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, emailed, http, lastEmailCodeFor, login, resetDatabase, seedAccounts, sent, TEST_PASSWORD } from "./helpers";

// The password `login` sets, so phone sign-in keeps working after an email is added.
const PASSWORD = TEST_PASSWORD;
const BUYER = "+992925550101";

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
});

/** Signs in by phone, then links `email` with `password`, returning the phone login's token. */
async function linkEmail(phone: string, email: string, password = PASSWORD) {
  const { token } = await login(phone);
  await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email }).expect(200);
  await http()
    .post("/v1/auth/email/link/confirm")
    .set(bearer(token))
    .send({ email, code: lastEmailCodeFor(email.trim().toLowerCase()), password })
    .expect(200);
  return token;
}

/** Email + password, then the emailed code: the raw verify response. */
async function emailSignIn(email: string, password = PASSWORD, app?: "buyer" | "supplier" | "admin") {
  await http().post("/v1/auth/email/request").send({ email, password }).expect(200);
  return http()
    .post("/v1/auth/email/verify")
    .send({ email, code: lastEmailCodeFor(email.trim().toLowerCase()), ...(app && { app }) });
}

describe("password rule", () => {
  it("needs 12 characters including a special character", () => {
    expect(passwordProblem("Cement-yard-2026")).toBeNull();
    expect(passwordProblem("short-1")).toBe("short");
    expect(passwordProblem("NoSpecialCharacters1")).toBe("special");
    expect(passwordProblem("only spaces ok")).toBe("special");
    expect(passwordProblem("дванадцать!!")).toBeNull();
  });
});

describe("adding an email", () => {
  it("needs a signed-in account", async () => {
    await http().post("/v1/auth/email/link/request").send({ email: "a@example.com" }).expect(401);
  });

  it("emails a code, then saves the email and a hashed password", async () => {
    const token = await login(BUYER).then((r) => r.token);
    const res = await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: " Ali@Example.COM " }).expect(200);
    expect(res.body).toEqual({ sent: true, expiresIn: 300 });
    expect(emailed.at(-1)).toMatchObject({ to: "ali@example.com" });

    const confirmed = await http()
      .post("/v1/auth/email/link/confirm")
      .set(bearer(token))
      .send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com"), password: PASSWORD })
      .expect(200);
    expect(confirmed.body).toMatchObject({ phone: BUYER, email: "ali@example.com" });

    const user = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } });
    expect(user.email).toBe("ali@example.com");
    expect(user.passwordHash).toBeTruthy();
    expect(user.passwordHash).not.toContain(PASSWORD);
  });

  it("an account without a password (signed in before passwords) must choose a strong one", async () => {
    const { id } = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } });
    const { token } = await signAccessToken(id);
    await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: "ali@example.com" }).expect(200);
    const missing = await http()
      .post("/v1/auth/email/link/confirm")
      .set(bearer(token))
      .send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com") })
      .expect(422);
    expect(missing.body.code).toBe("PASSWORD_REQUIRED");
    await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: "ali@example.com" }).expect(200);
    for (const password of ["short-1", "NoSpecialCharacters1"]) {
      const res = await http()
        .post("/v1/auth/email/link/confirm")
        .set(bearer(token))
        .send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com"), password })
        .expect(422);
      expect(res.body.code).toBe("WEAK_PASSWORD");
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } })).email).toBeNull();
  });

  it("refuses a wrong code", async () => {
    const token = await login(BUYER).then((r) => r.token);
    await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: "ali@example.com" }).expect(200);
    const code = lastEmailCodeFor("ali@example.com");
    const res = await http()
      .post("/v1/auth/email/link/confirm")
      .set(bearer(token))
      .send({ email: "ali@example.com", code: code === "111111" ? "222222" : "111111", password: PASSWORD })
      .expect(401);
    expect(res.body.code).toBe("OTP_INVALID");
  });

  it("refuses an email another account already uses", async () => {
    await linkEmail(BUYER, "ali@example.com");
    const other = await login("+992900000001").then((r) => r.token);
    const res = await http().post("/v1/auth/email/link/request").set(bearer(other)).send({ email: "ALI@example.com" }).expect(409);
    expect(res.body.code).toBe("EMAIL_TAKEN");
  });

  it("only lets the account that asked for the code use it", async () => {
    const mine = await login(BUYER).then((r) => r.token);
    await http().post("/v1/auth/email/link/request").set(bearer(mine)).send({ email: "ali@example.com" }).expect(200);
    const other = await login("+992900000001").then((r) => r.token);
    await http()
      .post("/v1/auth/email/link/confirm")
      .set(bearer(other))
      .send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com"), password: PASSWORD })
      .expect(401);
  });

  it("adding an email to an account with a password doesn't change it", async () => {
    const token = await login(BUYER).then((r) => r.token);
    await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: "ali@example.com" }).expect(200);
    await http()
      .post("/v1/auth/email/link/confirm")
      .set(bearer(token))
      .send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com") })
      .expect(200);
    expect((await emailSignIn("ali@example.com", PASSWORD)).status).toBe(200);
    // A second time replaces the email, still with the same password.
    await linkEmail(BUYER, "new@example.com");
    expect((await emailSignIn("new@example.com", PASSWORD)).status).toBe(200);
    await http().post("/v1/auth/email/request").send({ email: "ali@example.com", password: PASSWORD }).expect(401);
  });

  it("adding an email checks a given password", async () => {
    const token = await login(BUYER).then((r) => r.token);
    await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: "ali@example.com" }).expect(200);
    const res = await http()
      .post("/v1/auth/email/link/confirm")
      .set(bearer(token))
      .send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com"), password: "Another-pass-99" })
      .expect(401);
    expect(res.body.code).toBe("INVALID_CREDENTIALS");
    expect((await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } })).email).toBeNull();
  });
});

describe("signing in by email", () => {
  it("checks the password, then emails a code that signs in to the same account", async () => {
    await linkEmail(BUYER, "ali@example.com");
    sent.length = 0;
    const res = await emailSignIn("Ali@Example.com");
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ phone: BUYER, email: "ali@example.com" });
    expect(sent).toHaveLength(0); // email, not SMS

    const user = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER }, include: { logins: true } });
    expect(user.logins.map((l) => l.app)).toEqual(["buyer", "buyer"]);
  });

  it("refuses a wrong password or unknown email alike, sending nothing", async () => {
    await linkEmail(BUYER, "ali@example.com");
    const before = emailed.length;
    const wrong = await http().post("/v1/auth/email/request").send({ email: "ali@example.com", password: "Wrong-password-1" }).expect(401);
    const unknown = await http().post("/v1/auth/email/request").send({ email: "nobody@example.com", password: PASSWORD }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.code).toBe("INVALID_CREDENTIALS");
    expect(emailed.length).toBe(before);
  });

  it("needs a new code every time", async () => {
    await linkEmail(BUYER, "ali@example.com");
    await http().post("/v1/auth/email/request").send({ email: "ali@example.com", password: PASSWORD }).expect(200);
    const code = lastEmailCodeFor("ali@example.com");
    await http().post("/v1/auth/email/verify").send({ email: "ali@example.com", code }).expect(200);
    const reused = await http().post("/v1/auth/email/verify").send({ email: "ali@example.com", code }).expect(401);
    expect(reused.body.code).toBe("OTP_INVALID");
  });

  it("does not accept the code from adding the email", async () => {
    const token = await login(BUYER).then((r) => r.token);
    await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: "ali@example.com" }).expect(200);
    await http().post("/v1/auth/email/verify").send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com") }).expect(401);
  });

  it("applies the supplier and admin app rules", async () => {
    await linkEmail(BUYER, "ali@example.com");
    const res = await emailSignIn("ali@example.com", PASSWORD, "supplier");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NO_SUPPLIER");

    await linkEmail("+992900000001", "staff@example.com");
    expect((await emailSignIn("staff@example.com", PASSWORD, "supplier")).status).toBe(200);
  });

  it("throttles codes per email without revealing it", async () => {
    await linkEmail(BUYER, "ali@example.com");
    const before = emailed.length;
    for (let i = 0; i < 5; i++) {
      const res = await http().post("/v1/auth/email/request").send({ email: "ali@example.com", password: PASSWORD }).expect(200);
      expect(res.body).toEqual({ sent: true, expiresIn: 300 });
    }
    expect(emailed.length - before).toBe(3);
  });

  it("keeps phone sign-in working, now showing the email", async () => {
    await linkEmail(BUYER, "ali@example.com");
    const { user } = await login(BUYER);
    expect(user).toMatchObject({ email: "ali@example.com" });
  });
});
