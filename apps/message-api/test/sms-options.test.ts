import { describe, expect, it } from "vitest";
import { readProviders } from "../src/config";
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
