import { describe, expect, it } from "vitest";
import { createPushSender } from "../src/message-api";

describe("message-api pushes", () => {
  it("sends a push through message-api with help-api's key", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    let status = 200;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(status === 200 ? { messages: [] } : { code: "NOT_SENT", message: "No" }), { status });
    }) as unknown as typeof fetch;
    const push = createPushSender({ url: "http://message-api:4005/v1/", key: "k-help" }, fakeFetch);

    await push.send({ userId: "u1", app: "supplier", title: "StroyBazaar", text: "Reply to your request #3", data: { type: "help_reply", requestId: "r1" } });
    expect(calls[0]!.url).toBe("http://message-api:4005/v1/messages");
    expect((calls[0]!.init.headers as Record<string, string>)["X-Service-Key"]).toBe("k-help");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      channel: "push",
      to: { userId: "u1", app: "supplier" },
      purpose: "help_reply",
      title: "StroyBazaar",
      text: "Reply to your request #3",
      data: { type: "help_reply", requestId: "r1" },
    });

    status = 503;
    await expect(push.send({ userId: "u1", app: "buyer", title: "t", text: "x", data: {} })).rejects.toThrow("NOT_SENT");
  });
});
