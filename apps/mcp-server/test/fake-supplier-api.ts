import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

const t = (en: string, ru = en, tj = ru) => ({ en, ru, tj });

export const cements = {
  id: "cements",
  name: t("Cements", "Цементы", "Сементҳо"),
  path: [
    { id: "building-materials", name: t("Building materials", "Стройматериалы") },
    { id: "cements", name: t("Cements", "Цементы", "Сементҳо") },
  ],
  fallback: false,
  labels: [
    {
      key: "grade", name: t("Grade", "Марка"), description: null, family: "P1", fieldType: "single", unit: null,
      requirement: "required", condition: null, allowSuggestions: false, filter: true, shownOnPage: true, sortOrder: 1,
      values: [{ key: "m400", name: t("M400"), status: "approved" }, { key: "m500", name: t("M500"), status: "approved" }],
    },
  ],
};
const other = { id: "other-tools", name: t("Other tools", "Другие инструменты"), path: [{ id: "other-tools", name: t("Other tools") }], fallback: true, labels: [] };

const product = (id: string, name: ReturnType<typeof t>, subgroupId: string) => ({
  id, name, price: 78, unit: t("bag", "мешок"), unitId: "bag", subgroupId, specs: { grade: "m400" }, incomplete: false, classNote: null,
  catalogNotice: null, image: null, media: null, stock: 5, attributes: t(""), wholesaleTiers: [], active: true,
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
});
const order = (id: string, status: string, nextStatus: string | null, more: object = {}) => ({
  id, status, nextStatus, total: 720, city: "khujand", deliveryAddress: "Somoni 1", paymentMethod: "cod",
  lines: [{ productId: "p-1", productName: t("Cement M400", "Цемент М400"), unit: t("bag", "мешок"), quantity: 10, unitPrice: 72 }],
  createdAt: "2026-12-28T09:00:00.000Z", receiptConfirmedAt: null, way: "supplier", pickup: null, finalTotal: 720, delivery: null, canCancel: false, cancelled: null, ...more,
});

export type Seen = { method: string; path: string; headers: IncomingHttpHeaders; body: string };

/** supplier-api with a few fixed answers. `seen` holds every request; `override` answers a path instead ("GET /v1/orders"); "drop" cuts the connection. */
export async function fakeSupplierApi() {
  const seen: Seen[] = [];
  const override = new Map<string, { status: number; body: unknown } | "drop">();
  const answers: Record<string, unknown> = {
    "/v1/catalog/subgroups": [{ id: "cements", name: cements.name, path: cements.path, fallback: false }],
    "/v1/catalog/subgroups/cements": cements,
    "/v1/catalog/subgroups/other-tools": other,
    "/v1/catalog/nodes": [{ id: "building-materials", name: t("Building materials"), level: "category", fallback: false }],
    "/v1/units": [{ id: "bag", name: t("bag", "мешок", "халта"), aliases: ["мешок"] }],
    "/v1/products": [
      product("p-1", t("Cement M400", "Цемент М400", "Семент М400"), "cements"),
      product("p-2", t("Hammer", "Молоток", "Болға"), "other-tools"),
    ],
    "/v1/orders": [order("A7X2", "placed", "confirmed"), order("B1", "delivered", null)],
    "/v1/orders/A7X2": order("A7X2", "placed", "confirmed"),
    "/v1/orders/B1": order("B1", "delivered", null),
    "/v1/orders/P1": order("P1", "confirmed", "delivered", { way: "pickup", deliveryAddress: "", pickup: { address: "Market 5", note: null, readyAt: null } }),
    "/v1/orders/D1": order("D1", "confirmed", null, { way: "supplier_priced", finalTotal: 970, delivery: { state: "waiting_buyer", price: 250, declineNote: null, overdue: false } }),
  };
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += String(chunk)));
    req.on("end", () => {
      const path = new URL(req.url!, "http://x").pathname;
      seen.push({ method: req.method!, path, headers: req.headers, body });
      const changed = override.get(`${req.method} ${path}`);
      if (changed === "drop") return void req.socket.destroy();
      const answer = changed ?? (path in answers && req.method === "GET" ? { status: 200, body: answers[path] } : { status: 404, body: { code: "NOT_FOUND", message: "Not found." } });
      res.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    seen,
    override,
    close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }),
  };
}
