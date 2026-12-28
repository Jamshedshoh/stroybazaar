import { describe, expect, it } from "vitest";
import { createTwilioVerify, twilioClient, type VerifyClient } from "../src/providers/twilio-verify";
import { ProviderError } from "../src/providers/types";

/** An error shaped like the twilio package's RestException: the HTTP status and Twilio's own code. */
const rest = (status: number, code: number, message = `Twilio error ${code}`) => Object.assign(new Error(message), { status, code });

/** A Verify client that records each call and answers from `answers` in order (an Error is thrown). */
function fakeClient(answers: (Error | { sid: string } | { status: string })[]) {
  const calls: string[][] = [];
  const next = async <T>() => {
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer as T;
  };
  const client: VerifyClient = {
    createVerification: (to) => (calls.push(["start", to]), next()),
    createCheck: (to, code) => (calls.push(["check", to, code]), next()),
  };
  return { client, calls };
}

const SETTINGS = { accountSid: "AC1", authToken: "secret-tw", serviceSid: "VA1" };
const PHONE = "+12895550101";

describe("Twilio Verify", () => {
  it("starts a code and answers the verification SID as the provider's id", async () => {
    const { client, calls } = fakeClient([{ sid: "VE1" }]);
    const verifier = createTwilioVerify(SETTINGS, client);
    expect(await verifier.start(PHONE)).toEqual({ providerMessageId: "VE1", parts: 1 });
    expect(calls).toEqual([["start", PHONE]]);
  });

  it("approved is true; pending, canceled and max_attempts_reached are false", async () => {
    const { client, calls } = fakeClient([{ status: "approved" }, { status: "pending" }, { status: "canceled" }, { status: "max_attempts_reached" }]);
    const verifier = createTwilioVerify(SETTINGS, client);
    expect(await verifier.check(PHONE, "123456")).toBe(true);
    expect(await verifier.check(PHONE, "111111")).toBe(false);
    expect(await verifier.check(PHONE, "222222")).toBe(false);
    expect(await verifier.check(PHONE, "333333")).toBe(false);
    expect(calls[0]).toEqual(["check", PHONE, "123456"]);
  });

  it("Twilio's 404 and its 60202 (max check attempts) mean not approved", async () => {
    const { client } = fakeClient([rest(404, 20404, "The requested resource was not found"), rest(429, 60202, "Max check attempts reached")]);
    const verifier = createTwilioVerify(SETTINGS, client);
    expect(await verifier.check(PHONE, "123456")).toBe(false);
    expect(await verifier.check(PHONE, "123456")).toBe(false);
  });

  it("a check Twilio can't answer throws instead of counting as a wrong code", async () => {
    const { client } = fakeClient([rest(500, 20500, "Internal Server Error"), new Error("socket hang up")]);
    const verifier = createTwilioVerify(SETTINGS, client);
    const first = await verifier.check(PHONE, "123456").catch((e: unknown) => e);
    expect(first).toBeInstanceOf(ProviderError);
    expect(first).toMatchObject({ code: "20500", retriable: false });
    await expect(verifier.check(PHONE, "123456")).rejects.toMatchObject({ code: "VERIFY_UNREACHABLE", retriable: false });
  });

  it("a refused start says why and isn't retried", async () => {
    const { client } = fakeClient([rest(400, 60200, "Invalid parameter `To`")]);
    const error = await createTwilioVerify(SETTINGS, client).start(PHONE).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "60200", message: "Invalid parameter `To`", retriable: false });
  });

  it("Twilio's 429 on a start may be retried", async () => {
    const { client } = fakeClient([rest(429, 20429, "Too Many Requests")]);
    await expect(createTwilioVerify(SETTINGS, client).start(PHONE)).rejects.toMatchObject({ code: "20429", retriable: true });
  });

  it("a start that times out or loses its connection isn't 'maybe sent'", async () => {
    const { client } = fakeClient([new Error("timeout of 12000ms exceeded")]);
    await expect(createTwilioVerify(SETTINGS, client).start(PHONE)).rejects.toMatchObject({ code: "VERIFY_UNREACHABLE", retriable: false });
  });

  it("never puts the auth token in an error", async () => {
    const { client } = fakeClient([rest(401, 20003, "Authenticate")]);
    const error = await createTwilioVerify(SETTINGS, client).start(PHONE).catch((e: unknown) => e);
    expect(JSON.stringify({ ...(error as object), message: (error as Error).message })).not.toContain("secret-tw");
  });
});

describe("the twilio package client", () => {
  it("signs in with the auth token, or with an API key and its secret under the account", () => {
    const byToken = twilioClient({ accountSid: "AC123", authToken: "tw-secret" });
    expect([byToken.username, byToken.password, byToken.accountSid]).toEqual(["AC123", "tw-secret", "AC123"]);
    const byKey = twilioClient({ accountSid: "AC123", apiKey: "SK456", apiSecret: "key-secret" });
    expect([byKey.username, byKey.password, byKey.accountSid]).toEqual(["SK456", "key-secret", "AC123"]);
  });
});
