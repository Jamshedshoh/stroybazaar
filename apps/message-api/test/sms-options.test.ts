import { COUNTRY_IDS } from "@stroybazaar/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readProviders } from "../src/config";
import { consoleSms } from "../src/providers/console";
import { pickSms, smsReach } from "../src/sms-choice";
import type { Providers } from "../src/providers/types";

const OSONSMS = { OSONSMS_LOGIN: "acme", OSONSMS_TOKEN: "secret-oson", OSONSMS_SENDER: "StroyBazaar" };
const TWILIO = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "secret-tw", TWILIO_FROM: "StroyBazaar" };

const options = (p: Providers) => p.smsOptions!.map((o) => ({ name: o.name, ready: o.provider !== null, missing: o.missing }));

describe("SMS providers to switch between", () => {
  it("lists each SMS provider, ready or with the settings it lacks", () => {
    const p = readProviders({ SMS_PROVIDER: "osonsms", ...OSONSMS, ...TWILIO, TELNYX_API_KEY: "secret-tx" });
    expect(options(p)).toEqual([
      { name: "osonsms", ready: true, missing: [] },
      { name: "twilio", ready: true, missing: [] },
      { name: "telnyx", ready: false, missing: ["TELNYX_FROM"] },
    ]);
    expect(p.sms).toBe(p.smsOptions![0]!.provider);
    expect(p.smsOptions![1]!.provider!.name).toBe("twilio");
  });

  it("Twilio gets Verify only when TWILIO_VERIFY_SERVICE_SID is set too", () => {
    const twilio = (p: Providers) => p.smsOptions!.find((o) => o.name === "twilio")!.provider!;
    const telnyx = (p: Providers) => p.smsOptions!.find((o) => o.name === "telnyx")!.provider!;
    const TELNYX = { TELNYX_API_KEY: "secret-tx", TELNYX_FROM: "+15550100" };
    expect(twilio(readProviders({ ...TWILIO, ...TELNYX })).verify).toBeUndefined();
    const withVerify = readProviders({ ...TWILIO, ...TELNYX, TWILIO_VERIFY_SERVICE_SID: "VA123" });
    expect(twilio(withVerify).verify).toBeDefined();
    expect(telnyx(withVerify).verify).toBeUndefined();
    // The service id alone doesn't make Twilio ready.
    expect(options(readProviders({ TWILIO_VERIFY_SERVICE_SID: "VA123" }))[1]!.ready).toBe(false);
  });

  it("a Twilio account SID the twilio package refuses doesn't stop message-api; codes through Verify fail with the reason", async () => {
    // An API key's SID (SK…) pasted as the account SID: the twilio package throws when its client is built.
    const p = readProviders({ SMS_PROVIDER: "osonsms", ...OSONSMS, ...TWILIO, TWILIO_ACCOUNT_SID: "SK123", TWILIO_VERIFY_SERVICE_SID: "VA123" });
    const verify = p.smsOptions!.find((o) => o.name === "twilio")!.provider!.verify!;
    await expect(verify.start("+12895550101")).rejects.toMatchObject({ code: "NOT_CONFIGURED", retriable: false });
    await expect(verify.check("+12895550101", "123456")).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });

  it("Twilio signs in with TWILIO_API_KEY and TWILIO_API_SECRET instead of the auth token when they are set", async () => {
    const API_KEY = { TWILIO_API_KEY: "SK456", TWILIO_API_SECRET: "secret-key" };
    const authorizations: string[] = [];
    const fetch = (async (_url: string | URL, init?: RequestInit) => {
      authorizations.push(new Headers(init?.headers).get("authorization") ?? "");
      return new Response(JSON.stringify({ sid: "SM1", num_segments: "1" }), { status: 201, headers: { "content-type": "application/json" } });
    }) as typeof globalThis.fetch;
    const keyOnly = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_FROM: "StroyBazaar", ...API_KEY };
    // No auth token needed with a key; with both, the key is used.
    expect(options(readProviders(keyOnly))[1]).toEqual({ name: "twilio", ready: true, missing: [] });
    const twilio = readProviders({ ...TWILIO, ...API_KEY, SMS_PROVIDER: "twilio" }, fetch).sms;
    await twilio.send({ id: "m1", phone: "+12895550101", text: "hi", confidential: false });
    expect(authorizations).toEqual([`Basic ${Buffer.from("SK456:secret-key").toString("base64")}`]);
  });

  it("half an API key names the other half as missing, even with an auth token", () => {
    const p = readProviders({ SMS_PROVIDER: "osonsms", ...OSONSMS, ...TWILIO, TWILIO_API_KEY: "SK456" });
    expect(options(p)[1]).toEqual({ name: "twilio", ready: false, missing: ["TWILIO_API_SECRET"] });
    expect(() => readProviders({ ...TWILIO, TWILIO_API_SECRET: "secret-key", SMS_PROVIDER: "twilio" })).toThrow(
      "SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_API_KEY, TWILIO_API_SECRET, TWILIO_FROM",
    );
  });

  it("a half set-up provider doesn't stop message-api unless SMS_PROVIDER names it", () => {
    const p = readProviders({ SMS_PROVIDER: "osonsms", ...OSONSMS, TWILIO_AUTH_TOKEN: "secret-tw" });
    expect(options(p)[1]).toEqual({ name: "twilio", ready: false, missing: ["TWILIO_ACCOUNT_SID", "TWILIO_FROM"] });
    expect(JSON.stringify(options(p))).not.toContain("secret-tw");
  });

  it("a Telnyx sender name without a profile id is not ready", () => {
    const p = readProviders({ TELNYX_API_KEY: "k", TELNYX_FROM: "StroyBazaar" });
    expect(options(p)[2]).toEqual({ name: "telnyx", ready: false, missing: ["TELNYX_MESSAGING_PROFILE_ID"] });
  });

  it("starts on the console with every provider listed", () => {
    const p = readProviders({});
    expect(p.sms.name).toBe("console");
    expect(options(p)).toEqual([
      { name: "osonsms", ready: false, missing: ["OSONSMS_LOGIN", "OSONSMS_TOKEN", "OSONSMS_SENDER"] },
      { name: "twilio", ready: false, missing: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"] },
      { name: "telnyx", ready: false, missing: ["TELNYX_API_KEY", "TELNYX_FROM"] },
    ]);
  });
});

describe("SMS by country", () => {
  const p = readProviders({ SMS_PROVIDER: "osonsms", ...OSONSMS, ...TWILIO });
  afterEach(() => vi.unstubAllEnvs());

  it("a Tajik number stays on the main provider while another country goes through the other one", () => {
    expect(pickSms(p, { main: "osonsms", other: "twilio" }, "+992925550101")?.name).toBe("osonsms");
    expect(pickSms(p, { main: "osonsms", other: "twilio" }, "+998901234567")?.name).toBe("twilio");
  });

  it("no provider reaches it: none", () => {
    expect(pickSms(p, { main: "osonsms", other: null }, "+998901234567")).toBeNull();
  });

  it("an other-countries choice whose settings are gone reaches nothing", () => {
    expect(pickSms(p, { main: "osonsms", other: "telnyx" }, "+998901234567")).toBeNull();
  });

  it("the console reaches every number, but only Tajik ones in production", () => {
    expect(consoleSms.serves("+998901234567")).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(consoleSms.serves("+998901234567")).toBe(false);
    expect(consoleSms.serves("+992925550101")).toBe(true);
  });

  it("reach lists the countries a provider reaches", () => {
    expect(smsReach(p, { main: "osonsms" })).toEqual(["tj"]);
    expect(smsReach(p, { main: "osonsms", other: "twilio" })).toEqual([...COUNTRY_IDS]);
  });
});
