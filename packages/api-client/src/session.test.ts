import { afterEach, describe, expect, it, vi } from "vitest";
import { renewIfOld, tokenAge } from "./session";

/** An unsigned JWT-shaped token issued `secondsAgo` ago (only the payload is read). */
const tokenIssued = (secondsAgo: number) =>
  ["e30", btoa(JSON.stringify({ sub: "u", iat: Math.floor(Date.now() / 1000) - secondsAgo })).replace(/=+$/, ""), "sig"].join(".");

afterEach(() => vi.unstubAllGlobals());

describe("tokenAge", () => {
  it("reads iat", () => {
    expect(tokenAge(tokenIssued(2 * 86400))).toBeGreaterThanOrEqual(172799);
    expect(tokenAge(tokenIssued(2 * 86400))).toBeLessThanOrEqual(172801);
  });

  it("treats unreadable tokens as fresh, leaving them to the API", () => {
    expect(tokenAge("not-a-jwt")).toBe(0);
  });
});

describe("renewIfOld", () => {
  it("leaves tokens under a day old alone", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await renewIfOld(tokenIssued(3600), "http://auth/v1")).toEqual({ status: "fresh" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renews older tokens with auth-api", async () => {
    const fetch = vi.fn(async (_input: Request) =>
      new Response(JSON.stringify({ token: "new", tokenType: "Bearer", expiresAt: "2027-02-01T00:00:00.000Z", user: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    const old = tokenIssued(2 * 86400);
    expect(await renewIfOld(old, "http://auth/v1")).toEqual({ status: "renewed", token: "new", expiresAt: "2027-02-01T00:00:00.000Z" });
    const request = fetch.mock.calls[0]![0];
    expect(request.url).toBe("http://auth/v1/auth/refresh");
    expect(request.headers.get("Authorization")).toBe(`Bearer ${old}`);
  });

  it("reports an ended session so the app can drop it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "UNAUTHORIZED", message: "x" }), { status: 401 })));
    expect(await renewIfOld(tokenIssued(2 * 86400), "http://auth/v1")).toEqual({ status: "ended" });
  });

  it("gives up on a hung auth-api quickly, keeping the token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (request: Request) =>
          new Promise<Response>((_, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason))),
      ),
    );
    expect(await renewIfOld(tokenIssued(2 * 86400), "http://auth/v1", 50)).toEqual({ status: "fresh" });
  }, 1000);

  it("keeps the token when auth-api can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await renewIfOld(tokenIssued(2 * 86400), "http://auth/v1")).toEqual({ status: "fresh" });
  });
});
