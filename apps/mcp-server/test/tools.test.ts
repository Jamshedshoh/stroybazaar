import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { ProductCard } from "@stroybazaar/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { fakeSupplierApi } from "./fake-supplier-api";

const t = (s: string) => ({ en: s, ru: s, tj: s });
const cement = {
  name: { en: "Cement M400", ru: "Цемент М400", tj: "Семент М400" },
  attributes: t(""),
  subgroupId: "cements",
  unitId: "bag",
  specs: { grade: "m400" },
  classNote: null,
  price: 72,
  priceSource: "typed",
  stock: 200,
  photoId: null,
};

let api: Awaited<ReturnType<typeof fakeSupplierApi>>;
let server: Server;
let client: Client;
let mcpUrl: string;

type Result = { isError?: boolean; content: { type: string; text: string }[]; structuredContent?: Record<string, unknown> };
const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as Result;

beforeAll(async () => {
  api = await fakeSupplierApi();
  server = createApp({ supplierApiUrl: api.url }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  mcpUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: "Bearer secret-token", "X-Supplier-Id": "sup-1" } } }),
  );
});
beforeEach(() => {
  api.seen.length = 0;
  api.override.clear();
});
afterAll(async () => {
  await client.close();
  server.close();
  await api.close();
});

describe("the tools", () => {
  it("are nine that look up or prepare", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "browse_catalog", "get_order", "get_subgroup", "list_my_products", "list_orders", "list_units",
      "prepare_order_move", "prepare_product", "search_subgroups",
    ]);
    expect(tools.every((tool) => tool.annotations?.readOnlyHint)).toBe(true);
  });

  it("only ever read from supplier-api, as the supplier who asks", async () => {
    const results = [
      await call("search_subgroups", { words: "цемент" }),
      await call("browse_catalog"),
      await call("get_subgroup", { subgroupId: "cements" }),
      await call("list_units"),
      await call("list_my_products", { search: "цемент" }),
      await call("list_orders", { status: "placed" }),
      await call("get_order", { orderId: "A7X2" }),
      await call("prepare_product", cement),
      await call("prepare_order_move", { orderId: "A7X2" }),
    ];
    expect(results.map((r) => r.isError ?? false)).toEqual(Array(9).fill(false));
    expect(api.seen.length).toBeGreaterThanOrEqual(9);
    for (const request of api.seen) {
      expect(request.method).toBe("GET");
      expect(request.headers.authorization).toBe("Bearer secret-token");
      expect(request.headers["x-supplier-id"]).toBe("sup-1");
    }
  });

  it("refuse a caller without a token before asking supplier-api", async () => {
    const response = await fetch(mcpUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(response.status).toBe(401);
    expect(api.seen).toEqual([]);
  });

  it("find the supplier's products by typed words, folded", async () => {
    const found = await call("list_my_products", { search: "m400" });
    expect(found.content[0]!.text).toContain("p-1");
    expect(found.content[0]!.text).not.toContain("p-2");
  });

  it("don't pass off a missing route as an empty answer", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    api.override.set("GET /v1/catalog/subgroups", { status: 404, body: { code: "ROUTE_NOT_FOUND", message: "No route." } });
    expect((await call("search_subgroups", { words: "цемент" })).isError).toBe(true);
    logged.mockRestore();
  });

  it("report a refusal or an outage without addresses or tokens", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    api.override.set("GET /v1/orders", { status: 401, body: { code: "UNAUTHORIZED", message: "Missing or invalid token." } });
    const refused = await call("list_orders");
    api.override.set("GET /v1/orders", { status: 500, body: { code: "INTERNAL_ERROR", message: "Unexpected server error." } });
    const broken = await call("list_orders");

    const lone = createApp({ supplierApiUrl: "http://127.0.0.1:1/v1" }).listen(0, "127.0.0.1");
    await new Promise((done) => lone.once("listening", done));
    const other = new Client({ name: "test", version: "1" });
    await other.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${(lone.address() as AddressInfo).port}/mcp`), {
        requestInit: { headers: { Authorization: "Bearer secret-token" } },
      }),
    );
    const down = (await other.callTool({ name: "list_orders", arguments: {} })) as Result;
    await other.close();
    lone.close();

    for (const result of [refused, broken, down]) {
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).not.toMatch(/http|127\.0|secret-token/);
      expect(result.content[0]!.text.length).toBeLessThan(200);
    }
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret-token");
    logged.mockRestore();
  });
});

describe("prepare_product", () => {
  const prepared = async (changes: Record<string, unknown> = {}) => {
    const result = await call("prepare_product", { ...cement, ...changes });
    return { result, card: result.structuredContent?.card as ProductCard | undefined };
  };

  it("returns a complete card, with what the supplier already sells that looks the same", async () => {
    const { card } = await prepared();
    expect(card).toMatchObject({ kind: "product", needs: [], draft: cement, unit: { ru: "мешок" }, similar: [{ id: "p-1" }] });
    expect(card!.path.map((p) => p.ru)).toEqual(["Стройматериалы", "Цементы"]);
  });

  it("sees a longer name of the same product as similar, and another product as not", async () => {
    expect((await prepared({ name: { en: "Cement M400 Ghayur", ru: "Цемент М400 Гаюр", tj: "Семент М400 Ғаюр" } })).card!.similar).toHaveLength(1);
    expect((await prepared({ name: { en: "Cement M500", ru: "Цемент М500", tj: "Семент М500" }, specs: { grade: "m500" } })).card!.similar).toEqual([]);
  });

  it("says what is missing instead of guessing", async () => {
    const { card } = await prepared({ price: null, priceSource: null, stock: null, specs: {} });
    expect(card!.needs).toEqual(["spec:grade", "price", "stock"]);
  });

  it("wants a note in a catch-all subgroup", async () => {
    expect((await prepared({ subgroupId: "other-tools", specs: {} })).card!.needs).toEqual(["classNote"]);
  });

  it.each([
    [{ subgroupId: "nope" }, "subgroupId"],
    [{ unitId: "nope" }, "unitId"],
    [{ specs: { grade: "m999" } }, "grade"],
    [{ specs: { colour: "red" } }, "colour"],
    [{ subgroupId: null, specs: { grade: "m400" } }, "specs"],
  ])("answers %j with an error naming the field, and no card", async (changes, field) => {
    const { result, card } = await prepared(changes);
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain(field);
    expect(card).toBeUndefined();
  });
});

describe("prepare_order_move", () => {
  it("offers the order's one next step", async () => {
    const result = await call("prepare_order_move", { orderId: "A7X2" });
    expect(result.structuredContent!.card).toEqual({
      kind: "order_move", orderId: "A7X2", from: "placed", to: "confirmed", total: 720, city: "khujand", address: "Somoni 1",
      lines: [{ name: { en: "Cement M400", ru: "Цемент М400", tj: "Цемент М400" }, quantity: 10, unit: { en: "bag", ru: "мешок", tj: "мешок" } }],
    });
  });

  it("shows where an order is picked up", async () => {
    const result = await call("prepare_order_move", { orderId: "P1" });
    expect(result.structuredContent!.card).toMatchObject({ to: "delivered", address: "Market 5", pickup: true });
  });

  it("has no tool that sets a delivery price", async () => {
    expect((await client.listTools()).tools.filter((tool) => /price|cancel|driver/.test(tool.name))).toEqual([]);
  });

  it("shows the delivery price and the final total", async () => {
    const result = await call("get_order", { orderId: "D1" });
    expect(JSON.parse(result.content[0]!.text!)).toMatchObject({ total: 720, finalTotal: 970, deliveryPrice: { state: "waiting_buyer", price: 250 } });
  });

  it("sends nothing before the buyer accepted the delivery price", async () => {
    const result = await call("prepare_order_move", { orderId: "D1" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("accept a delivery price");
    expect(result.content[0]!.text).toContain("Orders page");
  });

  it("has nothing to offer for a delivered or unknown order", async () => {
    const delivered = await call("prepare_order_move", { orderId: "B1" });
    expect(delivered.isError).toBe(true);
    expect(delivered.content[0]!.text).toContain("no next step");
    expect((await call("prepare_order_move", { orderId: "nope" })).isError).toBe(true);
  });
});
