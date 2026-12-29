import { prisma } from "@stroybazaar/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { api, cement, claudeWill, JPEG, reset, says, start, staff, stop, supplier, say, uses, type Staff } from "./helpers";

let farida: Staff;
let yard: Awaited<ReturnType<typeof supplier>>;
let conversation: string;

beforeAll(start);
afterAll(stop);
beforeEach(async () => {
  await reset();
  yard = await supplier("Yard");
  farida = await staff("+992900000001", [yard]);
  conversation = (await farida.post("/conversations")).body.id;
  api.override.set("POST /v1/products", { status: 201, body: { id: "p-new" } });
  api.override.set("POST /v1/uploads", { status: 201, body: { id: "media-1" } });
});

const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});
const sent = (method: string, path: string) => api.seen.filter((r) => r.method === method && r.path === path);

async function productCard(draft: object = {}, fileIds: string[] = []) {
  claudeWill(uses(["prepare_product", { ...cement, ...draft }]), says("Готово"));
  return (await say(farida, conversation, "цемент 72", { fileIds })).cards.at(-1);
}
async function orderCard() {
  claudeWill(uses(["prepare_order_move", { orderId: "A7X2" }]), says("Готово"));
  return (await say(farida, conversation, "подтверди")).cards.at(-1);
}
const approve = (id: string, body: object = {}) => farida.post(`/cards/${id}/approve`, body);
const shown = async (id: string) => (await farida.get(`/conversations/${conversation}`)).body.cards.find((c: { id: string }) => c.id === id);

describe("approving a product", () => {
  it("adds it as the supplier who tapped", async () => {
    const card = await productCard();
    const { status, body } = await approve(card.id);
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: card.id, status: "done", resultId: "p-new", error: null });
    expect(await shown(card.id)).toEqual(body);
    const [request] = sent("POST", "/v1/products");
    expect(JSON.parse(request!.body)).toEqual({
      name: cement.name, attributes: cement.attributes, subgroupId: "cements", unitId: "bag", specs: { grade: "m400" }, classNote: null,
      price: 72, stock: 200, mediaId: null, wholesaleTiers: [], active: true,
    });
    expect(request!.headers.authorization).toBe(`Bearer ${farida.token}`);
    expect(request!.headers["x-supplier-id"]).toBe(yard.id);
    // Claude hears of it with the next message.
    claudeWill(says("ok"));
    await say(farida, conversation, "спасибо");
    const context = await prisma.assistantMessage.findFirst({ where: { conversationId: conversation, role: "system" }, orderBy: { seq: "desc" } });
    expect(context!.content).toContain("it is saved, p-new");
  });

  it("adds it once when tapped twice", async () => {
    const card = await productCard();
    const answers = await Promise.all([approve(card.id), approve(card.id)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    expect((await approve(card.id)).body.code).toBe("CARD_NOT_OPEN");
    expect(sent("POST", "/v1/products")).toHaveLength(1);
  });

  it("refuses one that isn't complete, and sends nothing", async () => {
    const card = await productCard({ price: null, specs: {} });
    const refused = await approve(card.id);
    expect([refused.status, refused.body.code, refused.body.details]).toEqual([422, "CARD_INCOMPLETE", { needs: ["spec:grade", "price"] }]);
    expect(sent("POST", "/v1/products")).toEqual([]);
    expect((await shown(card.id)).status).toBe("open");
  });

  it("saves what the supplier changed on the card", async () => {
    const card = await productCard({ price: null });
    const { status, body } = await approve(card.id, { draft: { ...cement, price: 75, stock: 10, specs: { grade: "m500" } } });
    expect(status).toBe(200);
    expect(body.card).toMatchObject({ draft: { price: 75, stock: 10 }, needs: [], unit: { ru: "мешок" } });
    expect(JSON.parse(sent("POST", "/v1/products")[0]!.body)).toMatchObject({ price: 75, stock: 10, specs: { grade: "m500" } });
  });

  it("uploads its photo first, and only once", async () => {
    const log = quiet();
    const { body: photo } = await farida.photo();
    const card = await productCard({ photoId: photo.id }, [photo.id]);
    api.override.set("POST /v1/products", { status: 422, body: { code: "INVALID_SPECS", message: "no" } });
    expect((await approve(card.id)).body).toMatchObject({ status: "failed", error: "INVALID_SPECS", resultId: null });
    api.override.set("POST /v1/products", { status: 201, body: { id: "p-new" } });
    expect((await approve(card.id)).body).toMatchObject({ status: "done", error: null });
    expect(sent("POST", "/v1/uploads")).toHaveLength(1);
    expect(sent("POST", "/v1/uploads")[0]!.body).toContain(JPEG.subarray(4).toString());
    expect(JSON.parse(sent("POST", "/v1/products")[1]!.body).mediaId).toBe("media-1");
    log.mockRestore();
  });

  it("leaves the photo out when the supplier removed it", async () => {
    const { body: photo } = await farida.photo();
    const card = await productCard({ photoId: photo.id }, [photo.id]);
    await approve(card.id, { draft: { ...cement, photoId: null } });
    expect(sent("POST", "/v1/uploads")).toEqual([]);
    expect(JSON.parse(sent("POST", "/v1/products")[0]!.body).mediaId).toBeNull();
  });

  it("can be tried again when the photo couldn't be uploaded", async () => {
    const log = quiet();
    const { body: photo } = await farida.photo();
    const card = await productCard({ photoId: photo.id }, [photo.id]);
    api.override.set("POST /v1/uploads", "drop");
    expect((await approve(card.id)).body).toMatchObject({ status: "failed", error: "PHOTO_FAILED" });
    expect(sent("POST", "/v1/products")).toEqual([]);
    log.mockRestore();
  });

  it.each(["drop" as const, { status: 500, body: { code: "INTERNAL_ERROR", message: "x" } }])("doesn't offer another try when nobody knows whether it was saved (%j)", async (answer) => {
    const log = quiet();
    const card = await productCard();
    api.override.set("POST /v1/products", answer);
    expect((await approve(card.id)).body.status).toBe("unknown");
    expect((await approve(card.id)).status).toBe(409);
    expect(sent("POST", "/v1/products")).toHaveLength(1);
    log.mockRestore();
  });

  it("gives up on a save that a restart cut off", async () => {
    const card = await productCard();
    await prisma.assistantCard.update({ where: { id: card.id }, data: { status: "saving", savingSince: new Date(Date.now() - 60_000) } });
    expect((await shown(card.id)).status).toBe("saving");
    await prisma.assistantCard.update({ where: { id: card.id }, data: { savingSince: new Date(Date.now() - 121_000) } });
    expect((await shown(card.id)).status).toBe("unknown");
    expect((await approve(card.id)).status).toBe(409);
    expect(sent("POST", "/v1/products")).toEqual([]);
  });

  it("works while the assistant is switched off", async () => {
    const card = await productCard();
    await prisma.assistantSettings.create({ data: { id: 1, enabled: false } });
    expect((await approve(card.id)).body.status).toBe("done");
  });

  it("is only for the person whose chat it is, with photos from that chat", async () => {
    const card = await productCard();
    const other = await staff("+992900000002", [yard]);
    expect((await other.post(`/cards/${card.id}/approve`)).status).toBe(404);
    const { body: theirs } = await other.photo();
    expect((await approve(card.id, { draft: { ...cement, photoId: theirs.id } })).status).toBe(404);
    expect(sent("POST", "/v1/products")).toEqual([]);
    expect((await shown(card.id)).status).toBe("open");
  });
});

describe("approving an order move", () => {
  it("moves the order one step", async () => {
    api.override.set("PATCH /v1/orders/A7X2", { status: 200, body: { id: "A7X2" } });
    const card = await orderCard();
    expect((await approve(card.id)).body).toMatchObject({ status: "done", resultId: "A7X2" });
    expect(JSON.parse(sent("PATCH", "/v1/orders/A7X2")[0]!.body)).toEqual({ status: "confirmed" });
  });

  it.each(["INVALID_STATUS_TRANSITION", "ORDER_CHANGED"])("says so when the order has moved meanwhile (%s)", async (code) => {
    api.override.set("PATCH /v1/orders/A7X2", { status: 409, body: { code, message: "x" } });
    const card = await orderCard();
    expect((await approve(card.id)).body).toMatchObject({ status: "failed", error: "ORDER_CHANGED" });
  });

  it("can be tried again after a lost connection: moving twice isn't possible", async () => {
    const log = quiet();
    api.override.set("PATCH /v1/orders/A7X2", "drop");
    const card = await orderCard();
    expect((await approve(card.id)).body).toMatchObject({ status: "failed", error: "UNAVAILABLE" });
    log.mockRestore();
  });
});

it("a replaced card can't be tapped", async () => {
  const first = await productCard();
  await productCard({ replacesCardId: first.id });
  expect((await approve(first.id)).body.code).toBe("CARD_NOT_OPEN");
});
