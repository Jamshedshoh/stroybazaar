import { afterEach, describe, expect, it, vi } from "vitest";
import { signInStep, type SignInContext } from "./sign-in";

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
    const fetch = respond(200, { sent: true, expiresIn: 300, channel: "email", to: "a***@example.com" });
    const result = await signInStep(form({ intent: "resetRequest", email: " Ali@Example.com " }), ctx);
    expect(result).toEqual({ state: { step: "resetCode", email: "ali@example.com", sentTo: "a***@example.com", channel: "email" } });
    expect((await sentBody(fetch)).body).toEqual({ email: "ali@example.com", app: "supplier" });
  });

  it("refuses sign-up where the app doesn't offer it, without calling the API", async () => {
    const fetch = respond(200, {});
    await expect(signInStep(form({ intent: "signupRequest", phone: "+992925550101" }), ctx)).rejects.toThrow("Sign-up");
    expect(fetch).not.toHaveBeenCalled();
  });
});
