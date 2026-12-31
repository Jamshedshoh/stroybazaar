import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "./index";
import { phoneRefusalMessage, signInCountries, signInStep, type SignInContext } from "./sign-in";

const session = { token: "t", tokenType: "Bearer", expiresAt: "2027-01-01T00:00:00.000Z", user: { id: "u" } };
const ctx: SignInContext = { authUrl: "http://auth/v1", app: "supplier", allowSignUp: false, describe: async (e) => (e as Error).message };

function respond(status: number, body: unknown) {
  const fetch = vi.fn(async (_input: Request) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const sentBody = async (fetch: ReturnType<typeof respond>) => {
  const request = fetch.mock.calls[0]![0];
  return { url: request.url, body: await request.json() };
};

afterEach(() => vi.unstubAllGlobals());

describe("signInStep", () => {
  it("sends +992 and the digits typed after it, even when they are too few", async () => {
    const fetch = respond(401, { code: "INVALID_CREDENTIALS", message: "Phone or password is incorrect." });
    await signInStep(form({ intent: "password", phone: "92 555 01", password: "pw" }), ctx);
    expect((await sentBody(fetch)).body).toMatchObject({ phone: "+9929255501" });
  });

  it("signs in with phone and password for the app", async () => {
    const fetch = respond(200, session);
    const result = await signInStep(form({ intent: "password", phone: "92 555 01 01", password: "pw" }), ctx);
    expect(result).toEqual({ session });
    expect(await sentBody(fetch)).toEqual({
      url: "http://auth/v1/auth/password/login",
      body: { phone: "+992925550101", password: "pw", app: "supplier" },
    });
  });

  it("moves an account without a password to setup", async () => {
    respond(409, { code: "PASSWORD_NOT_SET", message: "No password yet." });
    const result = await signInStep(form({ intent: "password", phone: "+992925550101", password: "pw" }), ctx);
    expect(result).toEqual({ state: { step: "needsSetup", phone: "+992925550101" } });
  });

  it("keeps the step and shows the error when refused", async () => {
    respond(401, { code: "INVALID_CREDENTIALS", message: "Phone or password is incorrect." });
    const result = await signInStep(form({ intent: "password", phone: "+992925550101", password: "pw" }), ctx);
    expect(result).toEqual({ state: { step: "password", phone: "+992925550101", error: "Phone or password is incorrect." } });
  });

  it("carries the setup token from the code to the password", async () => {
    respond(200, { setupToken: "setup-1", expiresIn: 600 });
    const verified = await signInStep(form({ intent: "setupVerify", phone: "+992925550101", code: "123456" }), ctx);
    expect(verified).toEqual({ state: { step: "setupPassword", phone: "+992925550101", setupToken: "setup-1" } });

    const fetch = respond(200, session);
    expect(await signInStep(form({ intent: "setupPassword", setupToken: "setup-1", password: "Strong-pass-123" }), ctx)).toEqual({ session });
    expect((await sentBody(fetch)).body).toEqual({ setupToken: "setup-1", password: "Strong-pass-123" });
  });

  it("says where the reset code went", async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, channel: "sms", to: "+992*****0101" });
    const result = await signInStep(form({ intent: "resetRequest", phone: "92 555 01 01" }), ctx);
    expect(result).toEqual({ state: { step: "resetCode", phone: "+992925550101", sentTo: "+992*****0101" } });
    expect((await sentBody(fetch)).body).toEqual({ phone: "+992925550101", app: "supplier" });
  });

  it("has no email sign-in: sign-in is by phone only", async () => {
    const fetch = respond(200, {});
    for (const intent of ["emailRequest", "emailVerify"]) {
      await expect(signInStep(form({ intent, email: "ali@example.com", password: "Strong-pass-123" }), ctx)).rejects.toThrow("Unknown sign-in step");
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses sign-up where the app doesn't offer it, without calling the API", async () => {
    const fetch = respond(200, {});
    await expect(signInStep(form({ intent: "signupRequest", phone: "+992925550101" }), ctx)).rejects.toThrow("Sign-up");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("password answer with codeRequired goes to loginCode with the token and masked number", async () => {
    respond(200, { codeRequired: true, challengeToken: "c-1", expiresIn: 300, to: "+992*****0101" });
    const result = await signInStep(form({ intent: "password", phone: "+992925550101", password: "pw" }), ctx);
    expect(result).toEqual({ state: { step: "loginCode", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101" } });
  });

  it("loginVerify returns the session", async () => {
    const fetch = respond(200, session);
    const result = await signInStep(form({ intent: "loginVerify", phone: "+992925550101", challengeToken: "c-1", code: " 123456 " }), ctx);
    expect(result).toEqual({ session });
    expect(await sentBody(fetch)).toEqual({ url: "http://auth/v1/auth/password/login/verify", body: { challengeToken: "c-1", code: "123456" } });
  });

  it("loginResend stays on loginCode and keeps the token", async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: "+992*****0101" });
    const result = await signInStep(form({ intent: "loginResend", phone: "+992925550101", challengeToken: "c-1" }), ctx);
    expect(result).toEqual({
      state: { step: "loginCode", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", notice: "codeResent" },
    });
    expect(await sentBody(fetch)).toEqual({ url: "http://auth/v1/auth/password/login/resend", body: { challengeToken: "c-1" } });
  });

  it("CHALLENGE_INVALID at loginVerify goes back to password", async () => {
    respond(401, { code: "CHALLENGE_INVALID", message: "This sign-in has expired." });
    const result = await signInStep(form({ intent: "loginVerify", phone: "+992925550101", challengeToken: "c-1", code: "123456" }), ctx);
    expect(result).toEqual({ state: { step: "password", phone: "+992925550101", error: "This sign-in has expired." } });
  });

  it("a wrong code at loginVerify stays on the code step", async () => {
    respond(401, { code: "OTP_INVALID", message: "The code is invalid." });
    const result = await signInStep(
      form({ intent: "loginVerify", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", code: "000000" }),
      ctx,
    );
    expect(result).toEqual({
      state: { step: "loginCode", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", error: "The code is invalid." },
    });
  });

  it("a Telegram code step says so", async () => {
    respond(200, { codeRequired: true, challengeToken: "c-1", expiresIn: 300, to: "+992*****0101", channel: "telegram" });
    const result = await signInStep(form({ intent: "password", phone: "+992925550101", password: "pw" }), ctx);
    expect(result).toEqual({
      state: { step: "loginCode", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", codeChannel: "telegram" },
    });
  });

  it("Send by SMS instead asks for an SMS and moves the step to SMS", async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const result = await signInStep(
      form({ intent: "loginSms", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", codeChannel: "telegram" }),
      ctx,
    );
    expect(result).toEqual({
      state: { step: "loginCode", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", codeChannel: "sms", notice: "codeResent" },
    });
    expect(await sentBody(fetch)).toEqual({ url: "http://auth/v1/auth/password/login/resend", body: { challengeToken: "c-1", channel: "sms" } });
  });

  it("a resend follows the way the code went", async () => {
    // Telegram refused the resend, so it was texted.
    const fetch = respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const result = await signInStep(form({ intent: "loginResend", phone: "+992925550101", challengeToken: "c-1", codeChannel: "telegram" }), ctx);
    expect(result).toEqual({
      state: {
        step: "loginCode",
        phone: "+992925550101",
        challengeToken: "c-1",
        sentTo: "+992*****0101",
        codeChannel: "sms",
        telegramFailed: true,
        notice: "codeResent",
      },
    });
    expect((await sentBody(fetch)).body).toEqual({ challengeToken: "c-1" });
  });

  it("a resend after Send by SMS instead stays SMS", async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const result = await signInStep(
      form({ intent: "loginResend", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", codeChannel: "sms" }),
      ctx,
    );
    expect(result).toEqual({
      state: { step: "loginCode", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", codeChannel: "sms", notice: "codeResent" },
    });
    expect((await sentBody(fetch)).body).toEqual({ challengeToken: "c-1", channel: "sms" });
  });

  it("a wrong Telegram code stays on the Telegram code step", async () => {
    respond(401, { code: "OTP_INVALID", message: "The code is invalid." });
    const result = await signInStep(
      form({ intent: "loginVerify", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101", codeChannel: "telegram", code: "000000" }),
      ctx,
    );
    expect(result).toEqual({
      state: {
        step: "loginCode",
        phone: "+992925550101",
        challengeToken: "c-1",
        sentTo: "+992*****0101",
        codeChannel: "telegram",
        error: "The code is invalid.",
      },
    });
  });

  const choice = { phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101" };

  it("a connected account's password leads to the choice", async () => {
    respond(200, { codeRequired: true, challengeToken: "c-1", expiresIn: 300, to: "+992*****0101", channel: null });
    const result = await signInStep(form({ intent: "password", phone: "+992925550101", password: "pw" }), ctx);
    expect(result).toEqual({ state: { step: "loginChoose", ...choice } });
  });

  it("choosing Telegram sends it there and opens the code step", async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "telegram" });
    const result = await signInStep(form({ intent: "chooseTelegram", ...choice }), ctx);
    expect(result).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "telegram" } });
    expect(await sentBody(fetch)).toEqual({ url: "http://auth/v1/auth/password/login/resend", body: { challengeToken: "c-1", channel: "telegram" } });
  });

  it("choosing SMS sends an SMS", async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const result = await signInStep(form({ intent: "chooseSms", ...choice }), ctx);
    expect(result).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "sms" } });
    expect((await sentBody(fetch)).body).toEqual({ challengeToken: "c-1", channel: "sms" });
  });

  it("choosing Telegram that goes by SMS says Telegram couldn't be reached", async () => {
    respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const result = await signInStep(form({ intent: "chooseTelegram", ...choice }), ctx);
    expect(result).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "sms", telegramFailed: true } });
  });

  it("the note stays through a resend by SMS and a wrong code", async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const resent = await signInStep(form({ intent: "loginResend", ...choice, codeChannel: "sms", telegramFailed: "1" }), ctx);
    expect(resent).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "sms", telegramFailed: true, notice: "codeResent" } });
    expect((await sentBody(fetch)).body).toEqual({ challengeToken: "c-1", channel: "sms" });

    respond(401, { code: "OTP_INVALID", message: "The code is invalid." });
    const wrong = await signInStep(form({ intent: "loginVerify", ...choice, codeChannel: "sms", telegramFailed: "1", code: "000000" }), ctx);
    expect(wrong).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "sms", telegramFailed: true, error: "The code is invalid." } });
  });

  it("Send by SMS instead is a choice, not Telegram failing", async () => {
    respond(200, { sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const result = await signInStep(form({ intent: "loginSms", ...choice, codeChannel: "telegram", telegramFailed: "1" }), ctx);
    expect(result).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "sms", notice: "codeResent" } });
  });

  it("a resend past the limit says no new code was sent", async () => {
    respond(200, { sent: false, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    const result = await signInStep(form({ intent: "loginResend", ...choice, codeChannel: "sms" }), ctx);
    expect(result).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "sms", notice: "codeLimit" } });
  });

  it("a pick past the limit opens the code step and says so", async () => {
    respond(200, { sent: false, expiresIn: 300, to: "+992*****0101", channel: "telegram" });
    const result = await signInStep(form({ intent: "chooseTelegram", ...choice }), ctx);
    expect(result).toEqual({ state: { step: "loginCode", ...choice, codeChannel: "telegram", notice: "codeLimit" } });
  });

  it("a failed send keeps the choice on screen", async () => {
    respond(503, { code: "CODE_NOT_SENT", message: "The code could not be sent." });
    const result = await signInStep(form({ intent: "chooseTelegram", ...choice }), ctx);
    expect(result).toEqual({ state: { step: "loginChoose", ...choice, error: "The code could not be sent." } });
  });

  it("an expired choice goes back to the password", async () => {
    respond(401, { code: "CHALLENGE_INVALID", message: "Enter your password again." });
    const result = await signInStep(form({ intent: "chooseSms", ...choice }), ctx);
    expect(result).toEqual({ state: { step: "password", phone: "+992925550101", error: "Enter your password again." } });
  });

  const buyer: SignInContext = { ...ctx, app: "buyer", allowSignUp: true };

  it("signupRequest with codeSent false skips the code", async () => {
    respond(200, { codeSent: false });
    const requested = await signInStep(form({ intent: "signupRequest", phone: "+992925557777" }), buyer);
    expect(requested).toEqual({ state: { step: "signupCode", phone: "+992925557777", signupWithoutCode: true } });

    const fetch = respond(200, session);
    const confirmed = await signInStep(
      form({ intent: "signupConfirm", phone: "+992925557777", signupWithoutCode: "1", password: "Strong-pass-123" }),
      buyer,
    );
    expect(confirmed).toEqual({ session });
    expect((await sentBody(fetch)).body).toEqual({ phone: "+992925557777", password: "Strong-pass-123" });
  });

  it("a driver's sign-up says it is one; a buyer's stays as it was", async () => {
    const confirm = form({ intent: "signupConfirm", phone: "+992925557777", code: "123456", password: "Strong-pass-123" });
    const fetch = respond(200, session);
    await signInStep(confirm, { ...ctx, app: "driver", allowSignUp: true });
    expect((await sentBody(fetch)).body).toMatchObject({ app: "driver" });
    const buyerFetch = respond(200, session);
    await signInStep(confirm, { ...ctx, app: "buyer", allowSignUp: true });
    expect((await sentBody(buyerFetch)).body).not.toHaveProperty("app");
  });

  it("signupRequest with codeSent true asks for the code", async () => {
    respond(200, { codeSent: true, expiresIn: 300 });
    const requested = await signInStep(form({ intent: "signupRequest", phone: "+992925557777" }), buyer);
    expect(requested).toEqual({ state: { step: "signupCode", phone: "+992925557777" } });
  });

  it("CODE_REQUIRED at signupConfirm returns to the phone step", async () => {
    respond(409, { code: "CODE_REQUIRED", message: "Sign-up now needs an SMS code." });
    const result = await signInStep(
      form({ intent: "signupConfirm", phone: "+992925557777", signupWithoutCode: "1", password: "Strong-pass-123" }),
      buyer,
    );
    expect(result).toEqual({ state: { step: "signup", phone: "+992925557777", error: "Sign-up now needs an SMS code." } });
  });
});

describe("phone countries", () => {
  it("the picked country's code goes before the typed number", async () => {
    const fetch = respond(200, session);
    await signInStep(form({ intent: "password", phone: "90 123 45 67", phoneCountry: "uz", password: "pw" }), ctx);
    expect((await sentBody(fetch)).body).toMatchObject({ phone: "+998901234567" });
  });

  it("without a picked country the number is Tajik, as before", async () => {
    const fetch = respond(200, session);
    await signInStep(form({ intent: "password", phone: "92 555 01 01", password: "pw" }), ctx);
    expect((await sentBody(fetch)).body).toMatchObject({ phone: "+992925550101" });
  });

  it("signInCountries asks auth-api which countries can sign in", async () => {
    const fetch = respond(200, { countries: ["tj", "uz"] });
    expect(await signInCountries("http://auth/v1")).toEqual(["tj", "uz"]);
    expect(fetch.mock.calls[0]![0].url).toBe("http://auth/v1/auth/countries");
  });

  it("signInCountries falls back to Tajikistan when auth-api doesn't answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await signInCountries("http://auth/v1")).toEqual(["tj"]);
  });
});

describe("phoneRefusalMessage", () => {
  const t = (key: string, vars?: Record<string, string | number>) => `${key} ${JSON.stringify(vars ?? {})}`;
  const refused = (code: string, details: Record<string, unknown>) => new ApiRequestError(403, code, "English message", details);

  it("names a refused country in the page's language", () => {
    expect(phoneRefusalMessage(refused("COUNTRY_NOT_ALLOWED", { country: "uz" }), t, "ru")).toBe('login.countryNotAllowed {"country":"Узбекистан"}');
  });

  it("a number of no served country gets the general text", () => {
    expect(phoneRefusalMessage(refused("COUNTRY_NOT_ALLOWED", { country: null }), t, "en")).toBe("login.countryUnknown {}");
  });

  it("an incomplete number says how many digits its country has", () => {
    expect(phoneRefusalMessage(refused("PHONE_INCOMPLETE", { country: "tj" }), t, "en")).toBe(
      'login.phoneIncomplete {"country":"Tajikistan","digits":9,"code":"+992"}',
    );
  });

  it("other errors are left to the caller", () => {
    expect(phoneRefusalMessage(refused("INVALID_CREDENTIALS", {}), t, "en")).toBeNull();
    expect(phoneRefusalMessage(new Error("boom"), t, "en")).toBeNull();
  });
});
