import { prisma } from "@stroybazaar/db";
import { telegramLinkHash } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createHelpBot, telegramSender } from "../src/bot";
import { TEXTS } from "../src/bot/texts";
import { TelegramUndelivered } from "../src/delivery";
import { person, resetDatabase } from "./helpers";

type Call = { method: string; params: Record<string, unknown> };
type Button = { text: string; callback_data?: string; request_contact?: boolean };

/** A fake Telegram Bot API: records every call; `failNext` makes the next sendMessage fail with Telegram's error. */
const telegram = {
  calls: [] as Call[],
  failNext: null as { error_code: number; description: string } | null,
  fetch: (async (url: string | URL, init?: RequestInit) => {
    const method = String(url).split("/").pop()!;
    const params: Record<string, unknown> = {};
    for (const [key, value] of new URLSearchParams(init?.body as URLSearchParams)) {
      params[key] = key === "reply_markup" ? JSON.parse(value) : value;
    }
    if (method === "sendMessage" && telegram.failNext) {
      const error = telegram.failNext;
      telegram.failNext = null;
      return new Response(JSON.stringify({ ok: false, ...error }), { status: error.error_code });
    }
    telegram.calls.push({ method, params });
    const result =
      method === "getMe"
        ? { id: 999, is_bot: true, first_name: "StroyBazaar", username: "sb_test_bot" }
        : method === "sendMessage"
          ? { message_id: telegram.calls.length, date: 0, chat: { id: Number(params.chat_id), type: "private" }, text: params.text }
          : true;
    return new Response(JSON.stringify({ ok: true, result }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch,
};

const SECRET = "s3cret-for-tests";
const bot = createHelpBot("123:TEST", { fetch: telegram.fetch, maxRetries: 0 });
const app = createApp({ publicUrl: "http://localhost:4006", telegram: telegramSender(bot), push: null, bot, webhookSecret: SECRET });

const CHAT = 5550001;
const from = { id: CHAT, is_bot: false, first_name: "Ali", last_name: "T", username: "ali_t", language_code: "ru" };
const chat = { id: CHAT, type: "private", first_name: "Ali" };
let updateId = 1;

const message = (fields: Record<string, unknown>) => ({
  update_id: updateId++,
  message: { message_id: updateId, date: 1_700_000_000, chat, from, ...fields },
});
const text = (value: string) =>
  message(value.startsWith("/") ? { text: value, entities: [{ type: "bot_command", offset: 0, length: value.split(" ")[0]!.length }] } : { text: value });
const press = (data: string) => ({
  update_id: updateId++,
  callback_query: { id: `cb${updateId}`, from, chat_instance: "ci", data, message: { message_id: 1, date: 1_700_000_000, chat, text: "…" } },
});
const post = (update: object, secret: string | null = SECRET) => {
  const req = request(app).post("/telegram");
  return (secret === null ? req : req.set("X-Telegram-Bot-Api-Secret-Token", secret)).send(update);
};

const sent = () => telegram.calls.filter((c) => c.method === "sendMessage");
const lastSent = () => sent().at(-1)!;
const buttons = (call: Call) => ((call.params.reply_markup as { inline_keyboard?: Button[][] })?.inline_keyboard ?? []).flat();

/** /start, then Russian, then buyer. */
async function setUp() {
  await post(text("/start")).expect(200);
  await post(press("lang:ru")).expect(200);
  await post(press("aud:buyer")).expect(200);
}

beforeEach(async () => {
  await resetDatabase();
  telegram.calls.length = 0;
  telegram.failNext = null;
});

async function seedFaq() {
  return prisma.faqSection.create({
    data: {
      audience: "buyer",
      position: 0,
      title: { en: "Orders", ru: "Заказы", tj: "Фармоишҳо" },
      entries: {
        create: [
          {
            position: 0,
            question: { en: "How do I pay?", ru: "Как оплатить?", tj: "Чӣ тавр пардохт кунам?" },
            answer: { en: "Cash.\n\nOr transfer.", ru: "Наличными.\n\nИли переводом.", tj: "Нақд.\n\nЁ интиқол." },
          },
        ],
      },
    },
    include: { entries: true },
  });
}

describe("the Telegram bot", () => {
  it("refuses an update without the secret", async () => {
    const wrong = await post(text("Hello"), "nope");
    expect(wrong.status).not.toBe(200);
    const missing = await post(text("Hello"), null);
    expect(missing.status).not.toBe(200);
    expect(sent()).toEqual([]);
    expect(await prisma.telegramContact.count()).toBe(0);
  });

  it("/start asks for the language, then buyer or supplier, then shows the FAQ menu", async () => {
    const section = await seedFaq();
    await post(text("/start")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.chooseLanguage);
    expect(buttons(lastSent()).map((b) => b.callback_data)).toEqual(["lang:ru", "lang:tj", "lang:en"]);

    await post(press("lang:ru")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.whoAreYou);
    expect(buttons(lastSent()).map((b) => b.callback_data)).toEqual(["aud:buyer", "aud:supplier"]);

    await post(press("aud:buyer")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.menu);
    expect(buttons(lastSent())).toEqual([
      { text: "Заказы", callback_data: `sec:${section.id}` },
      { text: TEXTS.ru.writeToUs, callback_data: "write" },
    ]);
    expect(await prisma.telegramContact.findUniqueOrThrow({ where: { chatId: String(CHAT) } })).toMatchObject({
      name: "Ali T",
      username: "ali_t",
      language: "ru",
      audience: "buyer",
    });
    expect(telegram.calls.filter((c) => c.method === "answerCallbackQuery")).toHaveLength(2);
  });

  it("a question's button shows its answer", async () => {
    const section = await seedFaq();
    await setUp();
    await post(press(`sec:${section.id}`)).expect(200);
    expect(buttons(lastSent()).map((b) => [b.text, b.callback_data])).toEqual([
      ["Как оплатить?", `faq:${section.entries[0]!.id}`],
      [TEXTS.ru.back, "menu"],
    ]);
    await post(press(`faq:${section.entries[0]!.id}`)).expect(200);
    expect(lastSent().params.text).toBe("Как оплатить?\n\nНаличными.\n\nИли переводом.");
    expect(buttons(lastSent()).map((b) => b.callback_data)).toEqual([`sec:${section.id}`, "menu"]);
  });

  it("text opens one request and later text joins it", async () => {
    await setUp();
    await post(text("Где мой заказ?")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.received(1));
    const before = sent().length;
    await post(text("Номер 15")).expect(200);
    expect(sent()).toHaveLength(before);

    const requests = await prisma.helpRequest.findMany({ include: { messages: { orderBy: { createdAt: "asc" } } } });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ number: 1, source: "telegram", audience: "buyer", topic: "other", status: "new", userId: null });
    expect(requests[0]!.messages.map((m) => m.text)).toEqual(["Где мой заказ?", "Номер 15"]);
  });

  it("two messages at once open one request", async () => {
    await setUp();
    await Promise.all([post(text("Первое")).expect(200), post(text("Второе")).expect(200)]);
    expect(await prisma.helpRequest.count()).toBe(1);
    expect(await prisma.helpRequestMessage.count()).toBe(2);
  });

  it("a repeated update is handled once", async () => {
    await setUp();
    const update = text("Один раз");
    await post(update).expect(200);
    await post(update).expect(200);
    expect(await prisma.helpRequestMessage.count()).toBe(1);
  });

  it("a shared own contact links the account and the chat's requests", async () => {
    const ali = await person("+992925550101");
    await prisma.user.update({ where: { id: ali.user.id }, data: { phoneVerifiedAt: new Date() } });
    await setUp();
    await post(text("Помогите")).expect(200);
    await post(press("write")).expect(200);
    expect(buttons(lastSent())).toEqual([]);
    const keyboard = (lastSent().params.reply_markup as { keyboard: Button[][] }).keyboard.flat();
    expect(keyboard).toEqual([{ text: TEXTS.ru.sharePhone, request_contact: true }]);

    await post(message({ contact: { phone_number: "992925550101", first_name: "Ali", user_id: CHAT } })).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.linked);
    expect(lastSent().params.reply_markup).toEqual({ remove_keyboard: true });
    expect(await prisma.telegramContact.findUniqueOrThrow({ where: { chatId: String(CHAT) } })).toMatchObject({
      phone: "+992925550101",
      userId: ali.user.id,
    });
    expect((await prisma.helpRequest.findFirstOrThrow()).userId).toBe(ali.user.id);

    await post(text("Ещё вопрос")).expect(200);
    expect((await prisma.helpRequestMessage.findFirstOrThrow({ where: { text: "Ещё вопрос" } })).authorId).toBe(ali.user.id);
  });

  it("a shared number without an account is kept, with nothing linked", async () => {
    await setUp();
    await post(message({ contact: { phone_number: "+992925559999", first_name: "Ali", user_id: CHAT } })).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.noAccount);
    expect(await prisma.telegramContact.findUniqueOrThrow({ where: { chatId: String(CHAT) } })).toMatchObject({ phone: "+992925559999", userId: null });
  });

  it("an account whose phone was never confirmed by SMS isn't linked", async () => {
    // Accounts made while the sign-up code was off: anyone could have typed this number.
    await person("+992925550101");
    await setUp();
    await post(text("Помогите")).expect(200);
    await post(message({ contact: { phone_number: "992925550101", first_name: "Ali", user_id: CHAT } })).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.unconfirmed);
    expect(lastSent().params.reply_markup).toEqual({ remove_keyboard: true });
    expect(await prisma.telegramContact.findUniqueOrThrow({ where: { chatId: String(CHAT) } })).toMatchObject({ phone: "+992925550101", userId: null });
    expect((await prisma.helpRequest.findFirstOrThrow()).userId).toBeNull();
  });

  it("someone else's contact is refused", async () => {
    await person("+992925550101");
    await setUp();
    await post(message({ contact: { phone_number: "992925550101", first_name: "Vali", user_id: 777 } })).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.notYourContact);
    expect(await prisma.telegramContact.findUniqueOrThrow({ where: { chatId: String(CHAT) } })).toMatchObject({ phone: null, userId: null });
  });

  it("long Russian messages, escaped as Telegram sends them, are taken or answered as too long", async () => {
    // Telegram writes every non-ASCII character as \uXXXX: six bytes per Cyrillic letter.
    const escaped = (update: object) => JSON.stringify(update).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    const raw = (update: object) =>
      request(app).post("/telegram").set("X-Telegram-Bot-Api-Secret-Token", SECRET).set("Content-Type", "application/json").send(escaped(update));
    await setUp();

    const longest = "Ж".repeat(4000);
    await raw(text(longest)).expect(200);
    expect((await prisma.helpRequestMessage.findFirstOrThrow()).text).toBe(longest);

    await raw(text("Ж".repeat(4050))).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.tooLong);
    expect(await prisma.helpRequestMessage.count()).toBe(1);
  });

  it("/help and other unknown commands show the menu and open no request", async () => {
    await setUp();
    await post(text("/help")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.noFaqs);
    await post(text("/settings")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.noFaqs);
    expect(await prisma.helpRequest.count()).toBe(0);
  });

  it("photos get the text-only answer", async () => {
    await setUp();
    await post(message({ photo: [{ file_id: "f1", file_unique_id: "u1", width: 10, height: 10 }] })).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.textOnly);
    expect(await prisma.helpRequest.count()).toBe(0);
  });

  it("text before choosing a language gets the language question", async () => {
    await post(text("Привет")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.chooseLanguage);
    expect(await prisma.helpRequest.count()).toBe(0);
  });

  it("after a request is closed, the next text opens a new one", async () => {
    await setUp();
    await post(text("Первый вопрос")).expect(200);
    await prisma.helpRequest.updateMany({ data: { status: "closed" } });
    await post(text("Второй вопрос")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.received(2));
    expect(await prisma.helpRequest.count()).toBe(2);
  });

  it("the 11th request in a day is refused", async () => {
    await setUp();
    for (let i = 1; i <= 10; i++) {
      await post(text(`Вопрос ${i}`)).expect(200);
      await prisma.helpRequest.updateMany({ data: { status: "closed" } });
    }
    await post(text("Вопрос 11")).expect(200);
    expect(lastSent().params.text).toBe(TEXTS.ru.limit);
    expect(await prisma.helpRequest.count()).toBe(10);
  });

  it("telegramSender marks a blocked chat", async () => {
    telegram.failNext = { error_code: 403, description: "Forbidden: bot was blocked by the user" };
    const error = await telegramSender(bot).send(String(CHAT), "Hello").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TelegramUndelivered);
    expect(error).toMatchObject({ blocked: true, message: "Forbidden: bot was blocked by the user" });

    telegram.failNext = { error_code: 400, description: "Bad Request: chat not found" };
    expect(await telegramSender(bot).send(String(CHAT), "Hello").catch((e: unknown) => e)).toMatchObject({ blocked: false });
  });
});

describe("sign-in link", () => {
  const TOKEN = "Qk3vX9_aB-cdEfGh1234567890abcdef";
  const PHONE = "+992925550101";
  const MASKED = "+992 ••• 0101";

  /** A link auth-api made for `userId`: valid for 10 minutes unless `values` say otherwise. */
  const linkFor = (userId: string, values: Partial<{ language: "en" | "ru" | "tj"; expiresAt: Date; usedAt: Date }> = {}) =>
    prisma.telegramLinkToken.create({
      data: { tokenHash: telegramLinkHash(TOKEN), userId, language: "tj", expiresAt: new Date(Date.now() + 600_000), ...values },
    });

  /** `/start <payload>` from another private chat. */
  const startFrom = (chatId: number, firstName: string, payload: string) => ({
    update_id: updateId++,
    message: {
      message_id: updateId,
      date: 1_700_000_000,
      chat: { id: chatId, type: "private", first_name: firstName },
      from: { id: chatId, is_bot: false, first_name: firstName },
      text: `/start ${payload}`,
      entities: [{ type: "bot_command", offset: 0, length: 6 }],
    },
  });

  it("a link connects this chat to the account, answers in the link's language, and asks no help questions", async () => {
    const { user } = await person(PHONE);
    await linkFor(user.id, { language: "tj" });
    await post(text(`/start ${TOKEN}`)).expect(200);

    expect(await prisma.telegramSignIn.findUniqueOrThrow({ where: { userId: user.id } })).toMatchObject({
      chatId: String(CHAT),
      name: "Ali T",
      language: "tj",
    });
    expect((await prisma.telegramLinkToken.findFirstOrThrow()).usedAt).toBeInstanceOf(Date);
    expect(sent()).toHaveLength(1);
    expect(lastSent().params).toMatchObject({ chat_id: String(CHAT), text: TEXTS.tj.signInConnected(MASKED) });
    expect(buttons(lastSent())).toEqual([]);
    expect(await prisma.telegramContact.count()).toBe(0);
  });

  it("an expired link connects nothing", async () => {
    const { user } = await person(PHONE);
    await linkFor(user.id, { language: "ru", expiresAt: new Date(Date.now() - 1000) });
    await post(text(`/start ${TOKEN}`)).expect(200);
    expect(await prisma.telegramSignIn.count()).toBe(0);
    expect((await prisma.telegramLinkToken.findFirstOrThrow()).usedAt).toBeNull();
    expect(sent().map((c) => c.params.text)).toEqual([TEXTS.ru.signInLinkExpired]);
  });

  it("an unknown link connects nothing and starts no help, answering in Telegram's language", async () => {
    await person(PHONE);
    await post(text("/start not-a-link-we-made")).expect(200);
    expect(await prisma.telegramSignIn.count()).toBe(0);
    expect(await prisma.telegramContact.count()).toBe(0);
    expect(sent().map((c) => c.params.text)).toEqual([TEXTS.ru.signInLinkExpired]);
  });

  it("a link works once, even pressed twice", async () => {
    const { user } = await person(PHONE);
    await linkFor(user.id, { language: "en" });
    await post(text(`/start ${TOKEN}`)).expect(200);
    await post(text(`/start ${TOKEN}`)).expect(200);
    expect(sent().map((c) => c.params.text)).toEqual([TEXTS.en.signInConnected(MASKED), TEXTS.en.signInLinkUsed]);
    expect(await prisma.telegramSignIn.count()).toBe(1);
  });

  it("two chats racing with one link connect one of them", async () => {
    const { user } = await person(PHONE);
    await linkFor(user.id, { language: "en" });
    await Promise.all([post(startFrom(6660001, "Bek", TOKEN)).expect(200), post(startFrom(6660002, "Dil", TOKEN)).expect(200)]);
    const connections = await prisma.telegramSignIn.findMany();
    expect(connections).toHaveLength(1);
    expect(sent().map((c) => c.params.text).sort()).toEqual([TEXTS.en.signInConnected(MASKED), TEXTS.en.signInLinkUsed].sort());
    const winner = sent().find((c) => c.params.text === TEXTS.en.signInConnected(MASKED))!;
    expect(connections[0]!.chatId).toBe(winner.params.chat_id);
  });

  it("connecting from another chat replaces the old one and tells it", async () => {
    const { user } = await person(PHONE);
    await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: "7770001", name: "Old", language: "ru" } });
    await linkFor(user.id, { language: "en" });
    await post(text(`/start ${TOKEN}`)).expect(200);

    expect(await prisma.telegramSignIn.findMany()).toEqual([
      expect.objectContaining({ userId: user.id, chatId: String(CHAT), name: "Ali T", language: "en" }),
    ]);
    expect(sent().map((c) => [c.params.chat_id, c.params.text])).toEqual([
      ["7770001", TEXTS.ru.signInMoved(MASKED)],
      [String(CHAT), TEXTS.en.signInConnected(MASKED)],
    ]);
  });

  it("a blocked old chat doesn't stop the move", async () => {
    const { user } = await person(PHONE);
    await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: "7770001", name: "Old", language: "ru" } });
    await linkFor(user.id, { language: "en" });
    telegram.failNext = { error_code: 403, description: "Forbidden: bot was blocked by the user" };
    await post(text(`/start ${TOKEN}`)).expect(200);
    expect((await prisma.telegramSignIn.findFirstOrThrow()).chatId).toBe(String(CHAT));
    expect(lastSent().params.text).toBe(TEXTS.en.signInConnected(MASKED));
  });

  it("connecting the same chat again tells nobody else", async () => {
    const { user } = await person(PHONE);
    await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: String(CHAT), name: "Ali T", language: "ru" } });
    await linkFor(user.id, { language: "en" });
    await post(text(`/start ${TOKEN}`)).expect(200);
    expect(sent().map((c) => c.params.text)).toEqual([TEXTS.en.signInConnected(MASKED)]);
    expect((await prisma.telegramSignIn.findFirstOrThrow()).language).toBe("en");
  });

  it("a plain /start still asks the language", async () => {
    await post(text("/start")).expect(200);
    expect(sent().map((c) => c.params.text)).toEqual([TEXTS.chooseLanguage]);
  });
});
