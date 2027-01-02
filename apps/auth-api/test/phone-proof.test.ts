import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, http, lastCodeFor, resetDatabase, sent, setSwitches } from "./helpers";

const DRIVER = "+992925557777";
const PASSWORD = "Cement-yard-2026";

/** Someone who signed up while no code was asked, so nobody knows the number is theirs. */
async function signUpWithoutCode(phone: string) {
  const { body } = await http().post("/v1/auth/signup/request").send({ phone }).expect(200);
  const res = await http().post("/v1/auth/signup/confirm").send({ phone, password: PASSWORD, app: "driver", ...body }).expect(200);
  return res.body.token as string;
}
const verifiedAt = async (phone: string) => (await prisma.user.findUniqueOrThrow({ where: { phone } })).phoneVerifiedAt;
const ask = (token: string) => http().post("/v1/auth/phone/code").set(bearer(token));
const prove = (token: string, code: string) => http().post("/v1/auth/phone/verify").set(bearer(token)).send({ code });

beforeEach(async () => {
  await resetDatabase();
  await setSwitches({ signUpCode: false });
});

describe("proving the phone of an account that signed up without a code", () => {
  it("sends a code to the account's own number, and marks it proved", async () => {
    const token = await signUpWithoutCode(DRIVER);
    expect(await verifiedAt(DRIVER)).toBeNull();
    expect((await ask(token).expect(200)).body).toMatchObject({ sent: true });
    expect(sent.at(-1)).toMatchObject({ phone: DRIVER, meta: { purpose: "signup_code" } });
    await prove(token, lastCodeFor(DRIVER)).expect(204);
    expect(await verifiedAt(DRIVER)).not.toBeNull();
  });

  it("refuses a wrong code, a used one, and another account's", async () => {
    const token = await signUpWithoutCode(DRIVER);
    const other = await signUpWithoutCode("+992925558888");
    await ask(token).expect(200);
    const code = lastCodeFor(DRIVER);
    await prove(token, code === "000000" ? "000001" : "000000").expect(401);
    await prove(other, code).expect(401);
    expect(await verifiedAt("+992925558888")).toBeNull();
    await prove(token, code).expect(204);
    await prove(token, code).expect(409);
  });

  it("isn't a code for signing up or setting a password", async () => {
    const token = await signUpWithoutCode(DRIVER);
    await ask(token).expect(200);
    const code = lastCodeFor(DRIVER);
    await http().post("/v1/auth/password/reset/confirm").send({ phone: DRIVER, code, password: `${PASSWORD}!`, app: "driver" }).expect(401);
    await http().post("/v1/auth/otp/verify").send({ phone: DRIVER, code, app: "driver" }).expect(401);
  });

  it("sends at most 3 in 10 minutes, and none once proved or to someone signed out", async () => {
    const token = await signUpWithoutCode(DRIVER);
    for (let i = 0; i < 4; i++) await ask(token).expect(200);
    expect(sent).toHaveLength(3);
    await prove(token, lastCodeFor(DRIVER)).expect(204);
    expect((await ask(token).expect(409)).body.code).toBe("PHONE_PROVED");
    await http().post("/v1/auth/phone/code").expect(401);
  });
});
