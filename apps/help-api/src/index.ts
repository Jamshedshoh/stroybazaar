import { createApp, resolveOptions } from "./app";
import { createHelpBot, telegramSender } from "./bot";

const port = Number(process.env.PORT ?? 4006);
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
const bot = token ? createHelpBot(token) : null;
const { publicUrl } = resolveOptions();

createApp({ telegram: bot && telegramSender(bot), bot, webhookSecret: secret }).listen(port, () => {
  console.log(`help-api listening on http://localhost:${port}`);
});

const COMMANDS = {
  ru: [
    { command: "start", description: "Начать сначала" },
    { command: "menu", description: "Частые вопросы" },
    { command: "language", description: "Сменить язык" },
  ],
  tg: [
    { command: "start", description: "Аз нав оғоз кардан" },
    { command: "menu", description: "Саволҳои маъмул" },
    { command: "language", description: "Иваз кардани забон" },
  ],
  en: [
    { command: "start", description: "Start over" },
    { command: "menu", description: "Common questions" },
    { command: "language", description: "Change the language" },
  ],
};

/** Webhook with TELEGRAM_WEBHOOK_SECRET (production); polling without it (local development, with its own bot). */
async function startBot() {
  if (!bot) {
    console.warn("TELEGRAM_BOT_TOKEN is not set: the Telegram bot is off, and replies to Telegram requests are marked undelivered");
    return;
  }
  // Russian is the default; Telegram calls Tajik "tg".
  await bot.api.setMyCommands({ commands: COMMANDS.ru });
  await bot.api.setMyCommands({ commands: COMMANDS.tg, language_code: "tg" });
  await bot.api.setMyCommands({ commands: COMMANDS.en, language_code: "en" });
  if (secret) {
    await bot.api.setWebhook({ url: `${publicUrl}/telegram`, secret_token: secret, allowed_updates: ["message", "callback_query"] });
    console.log(`Telegram webhook set to ${publicUrl}/telegram`);
  } else {
    await bot.api.deleteWebhook();
    console.log("Telegram bot polling (TELEGRAM_WEBHOOK_SECRET is not set)");
    await bot.startPolling();
  }
}

startBot().catch((error: unknown) => {
  // The error's name and Telegram's description only: never the token.
  console.error(`Telegram bot didn't start: ${error instanceof Error ? `${error.name}: ${error.message}` : "error"}`);
});
