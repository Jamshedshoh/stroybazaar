// The help bot: a language and "buyer or supplier", the Help FAQs as buttons, and requests to StroyBazaar from
// any text the person sends. Admins answer on the admin site; replies come back through telegramSender.
import { Prisma, prisma, type HelpAudience, type Language, type TelegramContact } from "@stroybazaar/db";
import { ApiError, loadHelpPage, telegramLinkHash } from "@stroybazaar/server";
import { HELP_TEXT_MAX, maskPhone, normalizeTelegramPhone, paragraphs } from "@stroybazaar/shared";
import { Bot, InlineKeyboardBuilder, ReplyKeyboardBuilder, type BotOptions, type Context } from "node-telegram-bot-api";
import { addPersonMessage, openRequest } from "../requests";
import { onePerChat } from "./chat-queue";
import { TEXTS } from "./texts";

export { telegramSender } from "./sender";

const WEEK_MS = 7 * 24 * 3600_000;
const TELEGRAM_TEXT_MAX = 4096;
const LANGUAGES = new Set<string>(["en", "ru", "tj"]);

/** True the first time an update id is seen; Telegram may deliver an update again. */
async function firstTime(updateId: number): Promise<boolean> {
  try {
    await prisma.telegramUpdate.create({ data: { updateId: BigInt(updateId) } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
    throw error;
  }
  if (updateId % 50 === 0) await prisma.telegramUpdate.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - WEEK_MS) } } });
  return true;
}

/** The chat's contact, created on its first update; name and username follow Telegram's. */
function contactOf(ctx: Context): Promise<TelegramContact> {
  const from = ctx.from!;
  const name = [from.first_name, from.last_name].filter(Boolean).join(" ") || from.username || String(from.id);
  const username = from.username ?? null;
  return prisma.telegramContact.upsert({
    where: { chatId: String(ctx.chatId) },
    create: { chatId: String(ctx.chatId), name, username },
    update: { name, username },
  });
}

const languageKeyboard = () => {
  const keyboard = new InlineKeyboardBuilder();
  for (const [code, label] of TEXTS.languages) keyboard.text(label, `lang:${code}`);
  return keyboard.build();
};

const askLanguage = (ctx: Context) => ctx.reply({ text: TEXTS.chooseLanguage, reply_markup: languageKeyboard() });

function askAudience(ctx: Context, language: Language) {
  const t = TEXTS[language];
  return ctx.reply({
    text: t.whoAreYou,
    reply_markup: new InlineKeyboardBuilder().text(t.buyer, "aud:buyer").row().text(t.supplier, "aud:supplier").build(),
  });
}

async function showMenu(ctx: Context, language: Language, audience: HelpAudience) {
  const t = TEXTS[language];
  const page = await loadHelpPage(audience);
  const keyboard = new InlineKeyboardBuilder();
  for (const section of page.sections) keyboard.text(section.title[language], `sec:${section.id}`).row();
  keyboard.text(t.writeToUs, "write");
  return ctx.reply({ text: page.sections.length > 0 ? t.menu : t.noFaqs, reply_markup: keyboard.build() });
}

async function showSection(ctx: Context, language: Language, audience: HelpAudience, sectionId: string) {
  const t = TEXTS[language];
  const section = (await loadHelpPage(audience)).sections.find((s) => s.id === sectionId);
  if (!section) return ctx.reply({ text: t.gone, reply_markup: new InlineKeyboardBuilder().text(t.toMenu, "menu").build() });
  const keyboard = new InlineKeyboardBuilder();
  for (const entry of section.entries) keyboard.text(entry.question[language], `faq:${entry.id}`).row();
  keyboard.text(t.back, "menu");
  return ctx.reply({ text: section.title[language], reply_markup: keyboard.build() });
}

async function showAnswer(ctx: Context, language: Language, audience: HelpAudience, entryId: string) {
  const t = TEXTS[language];
  for (const section of (await loadHelpPage(audience)).sections) {
    const entry = section.entries.find((e) => e.id === entryId);
    if (!entry) continue;
    const answer = paragraphs(entry.answer[language]).join("\n\n");
    const full = `${entry.question[language]}\n\n${answer}`;
    return ctx.reply({
      text: full.length <= TELEGRAM_TEXT_MAX ? full : answer.slice(0, TELEGRAM_TEXT_MAX),
      reply_markup: new InlineKeyboardBuilder().text(t.back, `sec:${section.id}`).text(t.toMenu, "menu").build(),
    });
  }
  return ctx.reply({ text: t.gone, reply_markup: new InlineKeyboardBuilder().text(t.toMenu, "menu").build() });
}

const shareKeyboard = (language: Language) =>
  new ReplyKeyboardBuilder().requestContact(TEXTS[language].sharePhone).build({ resize_keyboard: true, one_time_keyboard: true });

async function onButton(ctx: Context) {
  const data = ctx.callbackQuery?.data ?? "";
  await ctx.answerCallbackQuery();
  let contact = await contactOf(ctx);

  const [kind, value = ""] = data.split(":", 2) as [string, string?];
  if (kind === "lang" && LANGUAGES.has(value)) {
    contact = await prisma.telegramContact.update({ where: { id: contact.id }, data: { language: value as Language } });
    return contact.audience ? showMenu(ctx, contact.language!, contact.audience) : askAudience(ctx, contact.language!);
  }
  const language = contact.language;
  if (!language) return askLanguage(ctx);
  if (kind === "aud" && (value === "buyer" || value === "supplier")) {
    await prisma.telegramContact.update({ where: { id: contact.id }, data: { audience: value } });
    return showMenu(ctx, language, value);
  }
  const audience = contact.audience;
  if (!audience) return askAudience(ctx, language);
  if (kind === "menu") return showMenu(ctx, language, audience);
  if (kind === "sec") return showSection(ctx, language, audience, value);
  if (kind === "faq") return showAnswer(ctx, language, audience, value);
  if (kind === "write") {
    const t = TEXTS[language];
    return ctx.reply({ text: t.writePrompt, ...(!contact.userId && { reply_markup: shareKeyboard(language) }) });
  }
}

async function onContact(ctx: Context, contact: TelegramContact, language: Language) {
  const t = TEXTS[language];
  const shared = ctx.message!.contact!;
  // A forwarded contact card is someone else's: only the person's own number links the chat.
  if (shared.user_id !== ctx.from!.id) return ctx.reply({ text: t.notYourContact, reply_markup: shareKeyboard(language) });
  const phone = normalizeTelegramPhone(shared.phone_number);
  if (!phone) return ctx.reply({ text: t.badPhone, reply_markup: shareKeyboard(language) });

  // Only an account whose phone an SMS code proved: one made while the sign-up code was off may carry someone
  // else's number, and linking it would show that person this chat's requests.
  const account = await prisma.user.findUnique({ where: { phone }, select: { id: true, phoneVerifiedAt: true } });
  const user = account?.phoneVerifiedAt ? account : null;
  await prisma.$transaction([
    prisma.telegramContact.update({ where: { id: contact.id }, data: { phone, userId: user?.id ?? null } }),
    ...(user ? [prisma.helpRequest.updateMany({ where: { telegramContactId: contact.id, userId: null }, data: { userId: user.id } })] : []),
  ]);
  return ctx.reply({ text: user ? t.linked : account ? t.unconfirmed : t.noAccount, reply_markup: { remove_keyboard: true } });
}

async function onText(ctx: Context, contact: TelegramContact, language: Language, audience: HelpAudience, raw: string) {
  const t = TEXTS[language];
  const text = raw.trim();
  if (!text) return;
  if (text.length > HELP_TEXT_MAX) return ctx.reply({ text: t.tooLong });

  const open = await prisma.helpRequest.findFirst({
    where: { telegramContactId: contact.id, status: { not: "closed" } },
    orderBy: { createdAt: "desc" },
  });
  if (open) {
    await addPersonMessage(open, text, contact.userId);
    return;
  }
  try {
    const request = await openRequest({
      audience,
      topic: "other",
      source: "telegram",
      text,
      userId: contact.userId,
      telegramContactId: contact.id,
    });
    return ctx.reply({ text: t.received(request.number) });
  } catch (error) {
    if (error instanceof ApiError && error.code === "TOO_MANY_REQUESTS") return ctx.reply({ text: t.limit });
    throw error;
  }
}

/**
 * `/start <token>` from a "Connect Telegram" link (auth-api): sign-in codes for the account that made the link come
 * to this chat from now on. The link works once, for 10 minutes; claiming it is one update, so two presses (or two
 * chats) can't both use it. Answers in the link's language and leaves the help conversation alone.
 */
async function onSignInLink(ctx: Context, token: string) {
  const now = new Date();
  const link = await prisma.telegramLinkToken.findUnique({ where: { tokenHash: telegramLinkHash(token) } });
  const claimed = link && (await prisma.telegramLinkToken.updateMany({ where: { id: link.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } }));
  if (!link || !claimed || claimed.count === 0) {
    // A link the bot doesn't know gets the expired answer, in Telegram's language when it is one of ours.
    const asked = ctx.from?.language_code?.slice(0, 2);
    const t = TEXTS[link?.language ?? (asked && LANGUAGES.has(asked) ? (asked as Language) : "ru")];
    // A link still in date that couldn't be claimed was used, perhaps a moment ago by another press.
    const used = link && (link.usedAt !== null || link.expiresAt > now);
    return ctx.reply({ text: used ? t.signInLinkUsed : t.signInLinkExpired });
  }

  const from = ctx.from!;
  const chatId = String(ctx.chatId);
  const name = [from.first_name, from.last_name].filter(Boolean).join(" ") || (from.username ? `@${from.username}` : chatId);
  const account = await prisma.user.findUniqueOrThrow({ where: { id: link.userId }, select: { phone: true, telegramSignIn: true } });
  const previous = account.telegramSignIn;
  await prisma.telegramSignIn.upsert({
    where: { userId: link.userId },
    create: { userId: link.userId, chatId, name, language: link.language },
    update: { chatId, name, language: link.language, connectedAt: now },
  });
  console.info(`[help-bot] sign-in codes connected user=${link.userId}`);
  const phone = maskPhone(account.phone);
  // Best effort: the old chat may have blocked the bot.
  if (previous && previous.chatId !== chatId) {
    await ctx.api
      .sendMessage({ chat_id: previous.chatId, text: TEXTS[previous.language].signInMoved(phone) })
      .catch((error: unknown) => console.warn(`[help-bot] moved notice not sent user=${link.userId}: ${error instanceof Error ? error.name : "error"}`));
  }
  return ctx.reply({ text: TEXTS[link.language].signInConnected(phone) });
}

async function onMessage(ctx: Context) {
  const contact = await contactOf(ctx);
  const language = contact.language;
  if (!language) return askLanguage(ctx);
  if (ctx.message?.contact) return onContact(ctx, contact, language);
  if (!contact.audience) return askAudience(ctx, language);
  // /help or any other command but /start, /menu and /language: the menu, never a request reading "/help".
  const first = ctx.message?.entities?.[0];
  if (first?.type === "bot_command" && first.offset === 0) return showMenu(ctx, language, contact.audience);
  if (typeof ctx.message?.text === "string") return onText(ctx, contact, language, contact.audience, ctx.message.text);
  return ctx.reply({ text: TEXTS[language].textOnly });
}

export function createHelpBot(token: string, options?: BotOptions): Bot {
  const bot = new Bot(token, options);

  // Never the token: Telegram's description or the error's name only.
  bot.catch((error, ctx) => {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : "error";
    console.error(`[help-bot] update ${ctx.update.update_id} failed: ${reason}`);
  });

  // Private chats only, each update once, one at a time per chat.
  bot.use(async (ctx, next) => {
    if (ctx.chat?.type !== "private" || !ctx.from || ctx.chatId === undefined) return;
    if (!(await firstTime(ctx.update.update_id))) return;
    await onePerChat(String(ctx.chatId), () => Promise.resolve(next()));
  });

  bot.command("start", async (ctx) => {
    // A "Connect Telegram" link: `/start <token>`.
    const payload = typeof ctx.match === "string" ? ctx.match.trim() : "";
    if (payload) return onSignInLink(ctx, payload);
    const contact = await contactOf(ctx);
    // Starting over asks both questions again.
    await prisma.telegramContact.update({ where: { id: contact.id }, data: { audience: null } });
    await askLanguage(ctx);
  });
  bot.command("language", async (ctx) => {
    await contactOf(ctx);
    await askLanguage(ctx);
  });
  bot.command("menu", async (ctx) => {
    const contact = await contactOf(ctx);
    if (!contact.language) return askLanguage(ctx);
    if (!contact.audience) return askAudience(ctx, contact.language);
    await showMenu(ctx, contact.language, contact.audience);
  });
  bot.on("callback_query", onButton);
  bot.on("message", onMessage);
  return bot;
}
