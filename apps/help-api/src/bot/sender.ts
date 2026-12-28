import { TelegramApiError, type Bot } from "node-telegram-bot-api";
import { TelegramUndelivered, type TelegramSender } from "../delivery";

/** Sends admins' replies through the bot. 403 from Telegram means the person blocked it. */
export function telegramSender(bot: Bot): TelegramSender {
  return {
    async send(chatId, text) {
      try {
        await bot.api.sendMessage({ chat_id: chatId, text });
      } catch (error) {
        if (error instanceof TelegramApiError) throw new TelegramUndelivered(error.description, error.errorCode === 403);
        throw new TelegramUndelivered("Telegram couldn't be reached.", false);
      }
    },
  };
}
