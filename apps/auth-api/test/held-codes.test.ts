// Codes Twilio Verify holds: message-api says the provider sent its own code, so auth-api keeps the row by
// message-api's message id instead of a hash, and asks message-api to check what the person types.
import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { holdSmsCodes, http, resetDatabase, sent } from "./helpers";

const NEW = "+992935550303";

beforeEach(async () => {
  await resetDatabase();
  holdSmsCodes(true);
});

describe("sending codes Twilio holds", () => {
  it("a code Twilio holds is stored by its message id, not a hash", async () => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    expect(await prisma.otpCode.findFirstOrThrow({ where: { target: NEW } })).toMatchObject({
      channel: "sms",
      purpose: "signup",
      codeHash: null,
      messageId: "held-1",
      consumedAt: null,
    });
  });

  it("a held code still counts toward 3 per 10 minutes", async () => {
    for (let i = 0; i < 4; i++) await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    expect(sent).toHaveLength(3);
    expect(await prisma.otpCode.count({ where: { target: NEW } })).toBe(3);
  });
});
