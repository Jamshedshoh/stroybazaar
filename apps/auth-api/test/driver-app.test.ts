import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, lastCodeFor, resetDatabase, seedAccounts } from "./helpers";

const NEW = "+992925557777";
const PASSWORD = "Cement-yard-2026";
const lastLogin = (phone: string) => prisma.login.findFirst({ where: { user: { phone } }, orderBy: { createdAt: "desc" } });

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
});

describe("the driver website", () => {
  const signUp = async (body: object) => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    return http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: lastCodeFor(NEW), password: PASSWORD, ...body }).expect(200);
  };

  it("signs up and in, and the logins are the driver app's", async () => {
    await signUp({ app: "driver" });
    expect((await lastLogin(NEW))!.app).toBe("driver");
    await prisma.login.deleteMany();
    await http().post("/v1/auth/password/login").send({ phone: NEW, password: PASSWORD, app: "driver" }).expect(200);
    expect((await lastLogin(NEW))!.app).toBe("driver");
  });

  it("sign-ups that don't say the app stay the buyer's", async () => {
    await signUp({});
    expect((await lastLogin(NEW))!.app).toBe("buyer");
  });

  it("resets a password for the driver app, open to any account", async () => {
    await signUp({});
    await http().post("/v1/auth/password/reset/request").send({ phone: NEW, app: "driver" }).expect(200);
    await http().post("/v1/auth/password/reset/confirm").send({ phone: NEW, code: lastCodeFor(NEW), password: `${PASSWORD}!`, app: "driver" }).expect(200);
    expect((await lastLogin(NEW))!.app).toBe("driver");
  });
});
