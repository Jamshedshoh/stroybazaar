import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, http, resetDatabase, seedAccounts, setSwitches } from "./helpers";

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
