import { describe, expect, it } from "vitest";
import { readProviders } from "../src/config";
import { createExpoPush } from "../src/providers/expo";

type Call = { url: string; headers: Headers; body: unknown; signal: AbortSignal | null | undefined };

/** A fetch that records each request and answers each with the next of `answers`. */
function replies(...answers: [status: number, body: unknown][]) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)), signal: init?.signal });
    const [status, body] = answers.shift()!;
    return typeof body === "string"
      ? new Response(body, { status, headers: { "content-type": "text/html" } })
      : new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const push = { id: "m1", pushToken: "ExponentPushToken[abc]", title: "StroyBazaar", text: "Your order is ready", data: { orderId: "o1" } };

describe("Expo push", () => {
  it("sends one push and returns its ticket id", async () => {
    const { fetch, calls } = replies([200, { data: [{ status: "ok", id: "t-1" }] }]);
    const expo = createExpoPush({ accessToken: "expo-tok" }, fetch);
    expect(expo.name).toBe("expo");
    expect(await expo.send(push)).toEqual({ providerMessageId: "t-1", parts: 1 });
    expect(calls[0]!.url).toBe("https://exp.host/--/api/v2/push/send");
    expect(calls[0]!.body).toEqual([
      expect.objectContaining({ to: "ExponentPushToken[abc]", title: "StroyBazaar", body: "Your order is ready", data: { orderId: "o1" } }),
    ]);
    expect(calls[0]!.headers.get("authorization")).toBe("Bearer expo-tok");
    expect(calls[0]!.signal).toBeInstanceOf(AbortSignal);
  });

  it("sends no Authorization header without an access token", async () => {
    const { fetch, calls } = replies([200, { data: [{ status: "ok", id: "t-1" }] }]);
    await createExpoPush({}, fetch).send(push);
    expect(calls[0]!.headers.has("authorization")).toBe(false);
  });

  it("turns a DeviceNotRegistered ticket into a fatal error with that code", async () => {
    const { fetch } = replies([200, { data: [{ status: "error", message: "not a registered push token", details: { error: "DeviceNotRegistered" } }] }]);
    await expect(createExpoPush({}, fetch).send(push)).rejects.toMatchObject({ code: "DeviceNotRegistered", retriable: false });
  });

  it("retries when Expo itself fails, and not when it refuses the request", async () => {
    await expect(createExpoPush({}, replies([503, "<html>down</html>"]).fetch).send(push)).rejects.toMatchObject({ retriable: true });
    await expect(
      createExpoPush({}, replies([400, { errors: [{ code: "VALIDATION_ERROR", message: "bad" }] }]).fetch).send(push),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", retriable: false });
  });

  it("reads receipts", async () => {
    const { fetch, calls } = replies([
      200,
      { data: { "t-1": { status: "ok" }, "t-2": { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } } } },
    ]);
    expect(await createExpoPush({}, fetch).receipts!(["t-1", "t-2", "t-3"])).toEqual({
      "t-1": { ok: true },
      "t-2": { ok: false, error: "DeviceNotRegistered" },
    });
    expect(calls[0]!.url).toBe("https://exp.host/--/api/v2/push/getReceipts");
    expect(calls[0]!.body).toEqual({ ids: ["t-1", "t-2", "t-3"] });
  });

  it("asks for receipts 1000 ids at a time", async () => {
    const { fetch, calls } = replies([200, { data: { "t-0": { status: "ok" } } }], [200, { data: { "t-1000": { status: "ok" } } }]);
    const ids = Array.from({ length: 1001 }, (_, i) => `t-${i}`);
    expect(await createExpoPush({}, fetch).receipts!(ids)).toEqual({ "t-0": { ok: true }, "t-1000": { ok: true } });
    expect(calls.map((c) => (c.body as { ids: string[] }).ids.length)).toEqual([1000, 1]);
  });

  it("is chosen by PUSH_PROVIDER=expo", () => {
    expect(readProviders({ PUSH_PROVIDER: "expo" }).push.name).toBe("expo");
  });
});
