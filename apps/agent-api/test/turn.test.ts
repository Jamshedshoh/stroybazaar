import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@stroybazaar/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dayStart } from "../src/limits";
import { cleanUp, recoverInterrupted } from "../src/upkeep";
import { api, asked, cement, claudeAlways, claudeWill, JPEG, message, reply, reset, says, settled, start, staff, stop, supplier, say, uses, type Staff } from "./helpers";

let farida: Staff;
let conversation: string;

beforeAll(start);
afterAll(stop);
beforeEach(async () => {
  await reset();
  farida = await staff("+992900000001", [await supplier("Yard")]);
  conversation = (await farida.post("/conversations")).body.id;
});

/** Claude's 400, built by the SDK as it builds a real one. */
const refused = (message: string) => Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message } }, undefined, new Headers());
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

describe("a turn", () => {
  it("answers in the background", async () => {
    let finish = () => {};
    claudeWill(() => new Promise((done) => { finish = () => done(says("Салом!")); }));
    const sent = await farida.post(`/conversations/${conversation}/messages`, message("Привет"));
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ working: true, messages: [{ from: "you", text: "Привет" }] });
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    finish();
    const after = await settled(farida, conversation);
    expect(after.messages.map((m: { from: string; text: string }) => [m.from, m.text])).toEqual([["you", "Привет"], ["assistant", "Салом!"]]);
    expect(after.failure).toBeNull();
  });

  it("sends the agreed request", async () => {
    await prisma.assistantSettings.create({ data: { id: 1, model: "claude-opus-5-6" } });
    claudeWill(says("ok"));
    await say(farida, conversation, "Привет", { page: { screen: "order", id: "A7X2" } });
    const [params] = asked;
    expect(params).toMatchObject({
      model: "claude-opus-5-6", max_tokens: 16000, output_config: { effort: "medium" }, cache_control: { type: "ephemeral" },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    });
    expect(params!.tools!.map((tool) => (tool as { name: string }).name)).toEqual([
      "browse_catalog", "get_order", "get_subgroup", "list_my_products", "list_orders", "list_units",
      "prepare_order_move", "prepare_product", "search_subgroups",
    ]);
    expect(params!.messages.map((m) => m.role)).toEqual(["user", "system"]);
    expect(JSON.stringify(params!.messages[1])).toContain("A7X2");
    expect(JSON.stringify(params)).not.toContain(farida.token);
  });

  it("shows a prepared product as a card under the answer", async () => {
    claudeWill(uses(["get_subgroup", { subgroupId: "cements" }]), uses(["prepare_product", cement]), says("Проверьте карточку."));
    const after = await say(farida, conversation, "Цемент М400, 72 сомони, 200 мешков");
    expect(after.cards).toHaveLength(1);
    expect(after.cards[0]).toMatchObject({ status: "open", resultId: null, card: { kind: "product", needs: [], draft: { price: 72, priceSource: "typed" } } });
    expect(after.cards[0].afterMessageId).toBe(after.messages[1].id);
    expect(after.messages).toHaveLength(2);
    expect(api.seen.every((r) => r.method === "GET" && r.headers.authorization === `Bearer ${farida.token}`)).toBe(true);
  });

  it("answers every tool call of one response in one message", async () => {
    const both = uses(["list_units", {}], ["get_subgroup", { subgroupId: "nope" }], ["no_such_tool", {}]);
    claudeWill(both, says("ok"));
    await say(farida, conversation, "что есть?");
    const results = asked[1]!.messages.at(-1)!;
    expect(results.role).toBe("user");
    expect((results.content as { tool_use_id: string; is_error?: boolean }[]).map((r) => [r.tool_use_id, !!r.is_error])).toEqual(
      both.content.map((block, i) => [(block as { id: string }).id, i > 0]),
    );
  });

  it("only ever adds to the history Claude saw", async () => {
    claudeWill(uses(["list_units", {}]), says("one"), says("two"));
    const { body: photo } = await farida.photo();
    await say(farida, conversation, "первое", { fileIds: [photo.id] });
    await say(farida, conversation, "второе");
    const [first, second, third] = asked.map((params) => params.messages);
    expect(JSON.stringify(second!.slice(0, first!.length))).toBe(JSON.stringify(first));
    expect(JSON.stringify(third!.slice(0, second!.length))).toBe(JSON.stringify(second));
    expect(third!.some((m) => JSON.stringify(m).includes('"signature":"sig"'))).toBe(true);
  });

  it("sends a photo as an image and tells Claude its id", async () => {
    claudeWill(says("ok"));
    const { body: photo } = await farida.photo();
    const after = await say(farida, conversation, "", { fileIds: [photo.id] });
    expect(after.messages[0]).toMatchObject({ text: "", fileIds: [photo.id] });
    expect(asked[0]!.messages[0]!.content).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: JPEG.toString("base64") } },
    ]);
    expect(JSON.stringify(asked[0]!.messages[1])).toContain(photo.id);
  });

  it.each(["refusal", "max_tokens", "schema_enforcement_failed"])("runs no tool when Claude stops with %s", async (reason) => {
    const log = quiet();
    claudeWill(reply(uses(["prepare_product", cement]).content as never, reason));
    const after = await say(farida, conversation, "72");
    expect(after).toMatchObject({ failure: "error", cards: [] });
    expect(api.seen).toEqual([]);
    // The next message still makes a history Claude accepts.
    claudeWill(says("ok"));
    expect((await say(farida, conversation, "ещё раз")).failure).toBeNull();
    expect(asked[1]!.messages.map((m) => m.role)).toEqual(["user", "system", "assistant", "user", "system"]);
    log.mockRestore();
  });

  it("says it failed when Claude can't be reached, without logging what was said", async () => {
    const log = quiet();
    claudeWill(new Error("socket: secret words"));
    expect((await say(farida, conversation, "секрет")).failure).toBe("error");
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/секрет|secret words/);
    log.mockRestore();
  });

  it.each([[[]], [[{ type: "text", text: " \n" }]]])("keeps the chat usable when Claude adds nothing to a card: %j", async (nothing) => {
    claudeWill(uses(["prepare_product", { ...cement, price: null }]), reply(nothing));
    const after = await say(farida, conversation, "Цемент М400");
    expect(after).toMatchObject({ failure: null, cards: [{ status: "open" }] });
    expect(after.messages).toHaveLength(1);
    claudeWill(says("ok"));
    await say(farida, conversation, "72");
    // Claude refuses a history with an empty message in it.
    for (const { content } of asked[2]!.messages) {
      expect(content!.length).toBeGreaterThan(0);
      if (typeof content !== "string") for (const block of content!) if (block.type === "text") expect(block.text.trim()).not.toBe("");
    }
  });

  it("goes on with a chat begun before the instructions or tools changed", async () => {
    claudeWill(refused("messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation."), uses(["list_units", {}]), says("Салом!"));
    const after = await say(farida, conversation, "Привет");
    expect(after.failure).toBeNull();
    expect(after.messages.at(-1).text).toBe("Салом!");
    expect(asked[0]).not.toHaveProperty("thinking");
    for (const params of asked.slice(1)) {
      expect(params.thinking).toEqual({ type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } });
      expect(params.betas).toEqual(["thinking-binding-controls-2026-08-01"]);
    }
  });

  it("doesn't ask again after any other refusal", async () => {
    const log = quiet();
    claudeWill(refused("something else"), says("ok"));
    expect((await say(farida, conversation, "Привет")).failure).toBe("error");
    expect(asked).toHaveLength(1);
    log.mockRestore();
  });

  it("never asks Claude a 13th time", async () => {
    const log = quiet();
    claudeAlways(() => uses(["list_units", {}]));
    expect((await say(farida, conversation, "привет")).failure).toBe("error");
    expect(asked).toHaveLength(12);
    log.mockRestore();
  });
});

describe("prices", () => {
  const priced = async (text: string, draft: object, photo = false) => {
    claudeWill(uses(["prepare_product", { ...cement, ...draft }]), says("ok"));
    const fileIds = photo ? [(await farida.photo()).body.id] : [];
    return { card: (await say(farida, conversation, text, { fileIds })).cards.at(-1).card, fileIds };
  };

  it("stay blank when the supplier never wrote them", async () => {
    const { card } = await priced("Цемент М400, 200 мешков", { price: 85 });
    expect(card).toMatchObject({ draft: { price: null, priceSource: null }, needs: ["price"] });
    expect(JSON.stringify(asked[1]!.messages.at(-1))).toContain("left blank");
  });

  it("aren't the quantity, unless the number was written twice", async () => {
    const { card } = await priced("Цемент М400, 200 мешков", { price: 200, stock: 200 });
    expect(card).toMatchObject({ draft: { price: null, priceSource: null, stock: 200 }, needs: ["price"] });
    expect((await priced("нет, 200 мешков по 200", { price: 200, stock: 200 })).card.draft.price).toBe(200);
  });

  it("may be from a photo only when there is one", async () => {
    expect((await priced("цемент", { price: 85, priceSource: "photo" })).card.draft.price).toBeNull();
    expect((await priced("цемент", { price: 85, priceSource: "photo" }, true)).card.draft).toMatchObject({ price: 85, priceSource: "photo" });
  });

  it("without a source count as typed", async () => {
    expect((await priced("по 72", { priceSource: null })).card.draft).toMatchObject({ price: 72, priceSource: "typed" });
  });

  it("only use a picture from this chat", async () => {
    expect((await priced("по 72", { photoId: "someone-elses" })).card.draft.photoId).toBeNull();
    const { card, fileIds } = await priced("по 72", { photoId: null }, true);
    expect(card.draft.photoId).toBeNull();
    claudeWill(uses(["prepare_product", { ...cement, photoId: fileIds[0] }]), says("ok"));
    expect((await say(farida, conversation, "с фото")).cards.at(-1).card.draft.photoId).toBe(fileIds[0]);
  });
});

describe("cards that take another's place", () => {
  it("replace the card they name, in this chat only", async () => {
    claudeWill(uses(["prepare_product", { ...cement, price: null }]), says("Цена?"));
    const first = (await say(farida, conversation, "Цемент М400")).cards[0];
    const { body: elsewhere } = await farida.post("/conversations");
    claudeWill(uses(["prepare_product", { ...cement, replacesCardId: first.id }]), says("ok"));
    expect((await say(farida, elsewhere.id, "72")).cards[0].status).toBe("open");
    claudeWill(uses(["prepare_product", { ...cement, replacesCardId: first.id }]), says("ok"));
    expect((await say(farida, conversation, "72")).cards.map((c: { status: string }) => c.status)).toEqual(["replaced", "open"]);
  });

  it("replace an earlier card for the same order", async () => {
    claudeWill(uses(["prepare_order_move", { orderId: "A7X2" }]), says("ok"), uses(["prepare_order_move", { orderId: "A7X2" }]), says("ok"));
    await say(farida, conversation, "подтверди A7X2");
    expect((await say(farida, conversation, "ну?")).cards.map((c: { status: string }) => c.status)).toEqual(["replaced", "open"]);
  });
});

describe("limits", () => {
  it("record what every request cost, in a failed turn too", async () => {
    const log = quiet();
    claudeWill(uses(["list_units", {}]), reply([], "refusal"));
    await say(farida, conversation, "привет");
    const rows = await prisma.assistantUsage.findMany();
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => Number(r.costUsd))).toEqual([0.006, 0.006]);
    log.mockRestore();
  });

  it("stop the turn at the supplier's daily limit", async () => {
    claudeWill(reply(uses(["list_units", {}]).content as never, "tool_use", { output_tokens: 50_000 }), says("never"));
    const after = await say(farida, conversation, "привет");
    expect(after.failure).toBe("daily_limit");
    expect(asked).toHaveLength(1);
    expect((await farida.get("/assistant")).body).toEqual({ available: false, reason: "daily_limit" });
    const refused = await farida.post(`/conversations/${conversation}/messages`, message("ещё"));
    expect(refused.status).toBe(503);
    expect(refused.body).toMatchObject({ code: "ASSISTANT_UNAVAILABLE", details: { reason: "daily_limit" } });
    // Another supplier still has its own.
    const other = await staff("+992900000002", [await supplier("Other")]);
    expect((await other.get("/assistant")).body.available).toBe(true);
  });

  it("stop everyone at the monthly limit, counting only this month", async () => {
    const usage = (costUsd: number, createdAt: Date) =>
      prisma.assistantUsage.create({ data: { supplierId: "x", userId: "x", model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd, createdAt } });
    await usage(500, new Date(Date.now() - 32 * 24 * 3600_000));
    expect((await farida.get("/assistant")).body).toEqual({ available: true, reason: null });
    await usage(50, new Date());
    expect((await farida.get("/assistant")).body.reason).toBe("monthly_limit");
  });

  it("freeze a person who used up the day's tokens until the next day, at every supplier, and nobody else", async () => {
    const [yard, depot] = [await supplier("Yard 2"), await supplier("Depot")];
    const rustam = await staff("+992900000003", [yard, depot]);
    const colleague = await staff("+992900000004", [yard]);
    const use = (tokens: object, createdAt = new Date()) =>
      prisma.assistantUsage.create({ data: { supplierId: yard.id, userId: rustam.user.id, model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0, createdAt, ...tokens } });
    await use({ inputTokens: 500_000 }, new Date(dayStart().getTime() - 1));
    // What Claude reads again from its cache isn't counted.
    await use({ inputTokens: 30_000, outputTokens: 30_000, cacheWriteTokens: 39_999, cacheReadTokens: 900_000 });
    expect((await rustam.get("/assistant")).body).toEqual({ available: true, reason: null });
    await use({ outputTokens: 1 });
    for (const at of [rustam, rustam.as(depot.id)]) expect((await at.get("/assistant")).body).toEqual({ available: false, reason: "user_limit" });
    const { id } = (await rustam.post("/conversations")).body;
    const refused = await rustam.post(`/conversations/${id}/messages`, message("ещё"));
    expect([refused.status, refused.body.details]).toEqual([503, { reason: "user_limit" }]);
    expect((await colleague.get("/assistant")).body.available).toBe(true);
    await prisma.assistantSettings.create({ data: { id: 1, userDailyTokens: 100_001 } });
    expect((await rustam.get("/assistant")).body.available).toBe(true);
    await prisma.assistantSettings.update({ where: { id: 1 }, data: { userDailyTokens: 1, userFreeze: false } });
    expect((await rustam.get("/assistant")).body.available).toBe(true);
  });

  it("let an answer that has begun finish when the person's tokens run out", async () => {
    await prisma.assistantSettings.create({ data: { id: 1, userDailyTokens: 10_000 } });
    claudeWill(reply(uses(["list_units", {}]).content as never, "tool_use", { output_tokens: 20_000 }), says("Готово"));
    const after = await say(farida, conversation, "привет");
    expect([after.failure, after.messages.at(-1).text]).toEqual([null, "Готово"]);
    expect((await farida.get("/assistant")).body.reason).toBe("user_limit");
  });

  it("switch off", async () => {
    await prisma.assistantSettings.create({ data: { id: 1, enabled: false } });
    expect((await farida.get("/assistant")).body).toEqual({ available: false, reason: "off" });
    expect((await farida.post(`/conversations/${conversation}/messages`, message("a"))).status).toBe(503);
  });
});

describe("upkeep", () => {
  it("ends turns a restart cut off, and the chat goes on", async () => {
    await prisma.assistantConversation.update({ where: { id: conversation }, data: { workingSince: new Date() } });
    await prisma.assistantMessage.createMany({
      data: [
        { conversationId: conversation, seq: 1, role: "user", content: [{ type: "text", text: "a" }], shown: "a" },
        { conversationId: conversation, seq: 2, role: "system", content: "context" },
      ],
    });
    await recoverInterrupted();
    expect((await farida.get(`/conversations/${conversation}`)).body).toMatchObject({ working: false, failure: "error" });
    claudeWill(says("ok"));
    await say(farida, conversation, "b");
    expect(asked[0]!.messages.map((m) => m.role)).toEqual(["user", "system", "assistant", "user", "system"]);
  });

  it("deletes chats 90 days after their last message, with their photos, and photos never sent after a day; the costs stay", async () => {
    claudeWill(says("ok"));
    const { body: photo } = await farida.photo();
    await farida.photo();
    await say(farida, conversation, "a", { fileIds: [photo.id] });
    const inDays = (n: number) => new Date(Date.now() + n * 24 * 3600_000);
    await cleanUp(inDays(2));
    expect(await prisma.assistantFile.findMany({ select: { id: true } })).toEqual([{ id: photo.id }]);
    await cleanUp(inDays(89));
    expect(await prisma.assistantConversation.count()).toBe(1);
    await cleanUp(inDays(91));
    expect([await prisma.assistantConversation.count(), await prisma.assistantMessage.count(), await prisma.assistantFile.count()]).toEqual([0, 0, 0]);
    expect(await prisma.assistantUsage.count()).toBe(1);
  });
});
