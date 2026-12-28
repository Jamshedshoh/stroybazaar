import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ProviderError } from "../src/providers/types";
import { fakeSms, fakeTwilio, fakeVerify, http, KEY, providers, resetDatabase, sms, verifyChecks, verifyHttp } from "./helpers";

beforeEach(resetDatabase);

const PHONE = "+12895550101";

/** Sends a code through Twilio Verify, as auth-api does; answers message-api's id for it. */
async function sendCode(): Promise<string> {
  const res = await verifyHttp()
    .post("/v1/messages")
    .set(KEY)
    .send(sms({ to: { phone: PHONE }, purpose: "login_code", oneTimeCode: true }))
    .expect(201);
  return res.body.messages[0].id;
}

const check = (id: string, code = "123456", headers: Record<string, string> = KEY, app = verifyHttp) =>
  app().post(`/v1/messages/${id}/code-check`).set(headers).send({ code });

describe("POST /v1/messages/{id}/code-check", () => {
  it("approves the right code for the number the code went to", async () => {
    const id = await sendCode();
    expect((await check(id).expect(200)).body).toEqual({ approved: true });
    expect(verifyChecks).toEqual([{ phone: PHONE, code: "123456" }]);
  });

  it("a wrong, expired or used-up code is not approved", async () => {
    const id = await sendCode();
    fakeVerify.answer = false;
    expect((await check(id, "654321").expect(200)).body).toEqual({ approved: false });
  });

  it("a check Twilio can't answer is 502 CHECK_FAILED, not a wrong code", async () => {
    const id = await sendCode();
    fakeVerify.answer = new ProviderError("20500", "Internal error", false);
    expect((await check(id).expect(502)).body).toMatchObject({ code: "CHECK_FAILED" });
  });

  it("only the service that sent the code can check it", async () => {
    const id = await sendCode();
    const twoServices = createApp({
      providers: { ...providers, sms: fakeTwilio },
      serviceKeys: new Map([
        ["k-auth", "auth-api"],
        ["k-help", "help-api"],
      ]),
    });
    const res = await check(id, "123456", { "X-Service-Key": "k-help" }, () => request(twoServices)).expect(404);
    expect(res.body).toMatchObject({ code: "MESSAGE_NOT_FOUND" });
    expect(verifyChecks).toEqual([]);
  });

  it("an ordinary SMS, an email or an unknown id has no code to check", async () => {
    const plain = (await verifyHttp().post("/v1/messages").set(KEY).send(sms({ to: { phone: PHONE } })).expect(201)).body.messages[0].id;
    const email = (
      await http()
        .post("/v1/messages")
        .set(KEY)
        .send({ channel: "email", to: { email: "a@example.com" }, purpose: "test", subject: "Hi", text: "Hello" })
        .expect(201)
    ).body.messages[0].id;
    for (const id of [plain, email, "no-such-message"]) {
      expect((await check(id).expect(404)).body).toMatchObject({ code: "MESSAGE_NOT_FOUND" });
    }
    expect(verifyChecks).toEqual([]);
  });

  it("a code sent through Twilio can still be checked after the SMS provider changes", async () => {
    const id = await sendCode();
    // SMS now go through another provider; Twilio is still set up.
    const switched = createApp({
      providers: { ...providers, sms: fakeSms, smsOptions: [{ name: "twilio", provider: fakeTwilio, missing: [] }] },
      serviceKeys: new Map([["k-auth", "auth-api"]]),
    });
    expect((await check(id, "123456", KEY, () => request(switched)).expect(200)).body).toEqual({ approved: true });
  });

  it("a code whose provider no longer has Verify can't be checked: 502", async () => {
    const id = await sendCode();
    expect((await check(id, "123456", KEY, http).expect(502)).body).toMatchObject({ code: "CHECK_FAILED" });
  });

  it("refuses a request without a valid service key, or a code that isn't digits", async () => {
    const id = await sendCode();
    await check(id, "123456", {}).expect(401);
    await check(id, "12ab56").expect(422);
    expect(verifyChecks).toEqual([]);
  });
});
