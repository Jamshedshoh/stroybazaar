import { prisma } from "@stroybazaar/db";
import { ApiError, newTelegramLinkToken, TELEGRAM_LINK_TTL_SECONDS, telegramLinkHash, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { disconnectedNotice, type TelegramSender } from "../telegram";
import { maskTarget } from "./password";

/** Links one account may ask for in `LINK_WINDOW_MS`: enough for a few tries, not for filling the table. */
const LINKS_PER_WINDOW = 5;
const LINK_WINDOW_MS = 10 * 60 * 1000;

export type TelegramSettings = {
  telegram: TelegramSender;
  /** The bot's username, for t.me links (TELEGRAM_BOT_USERNAME); null: connecting isn't available. */
  botUsername: string | null;
};

/** Connecting Telegram for sign-in codes, for every signed-in account: read it, start it, end it. */
export function registerTelegramRoutes(api: ApiRouter, { telegram, botUsername }: TelegramSettings) {
  async function status(userId: string) {
    const connection = await prisma.telegramSignIn.findUnique({ where: { userId } });
    return {
      available: botUsername !== null,
      connected: connection !== null,
      name: connection?.name ?? null,
      connectedAt: connection?.connectedAt.toISOString() ?? null,
    };
  }

  api.route({
    method: "get",
    path: "/auth/telegram",
    tags: ["Telegram"],
    summary: "Your Telegram for sign-in codes",
    description:
      "Whether connecting is available (the server knows its bot), and whether this account is connected: then every phone + password sign-in asks for a code, sent to Telegram.",
    access: "authenticated",
    response: { status: 200, description: "The connection.", schema: S.TelegramStatus },
    errors: [401],
    handler: ({ user }) => status(user.id),
  });

  api.route({
    method: "post",
    path: "/auth/telegram/link",
    tags: ["Telegram"],
    summary: "A link that connects Telegram",
    description: [
      "A one-time `https://t.me/<bot>?start=<token>` link, good for 10 minutes. Pressing Start in Telegram connects that chat to this account (replacing any other), and the bot answers in `language`. Poll `GET /auth/telegram` to see it connected.",
      "",
      "Errors: `TELEGRAM_OFF` (503) when the server has no bot; `TOO_MANY_LINKS` (429) after 5 links in 10 minutes.",
    ].join("\n"),
    access: "authenticated",
    body: S.TelegramLinkRequest,
    response: { status: 200, description: "The link.", schema: S.TelegramLink },
    errors: [401, 422, 429, 503],
    handler: async ({ body, user }) => {
      if (!botUsername) throw new ApiError(503, "TELEGRAM_OFF", "Connecting Telegram isn't available yet.");
      const recent = await prisma.telegramLinkToken.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - LINK_WINDOW_MS) } } });
      if (recent >= LINKS_PER_WINDOW) throw new ApiError(429, "TOO_MANY_LINKS", "Too many Telegram links. Try again in a few minutes.");
      const token = newTelegramLinkToken();
      await prisma.telegramLinkToken.create({
        data: {
          tokenHash: telegramLinkHash(token),
          userId: user.id,
          language: body.language,
          expiresAt: new Date(Date.now() + TELEGRAM_LINK_TTL_SECONDS * 1000),
        },
      });
      return { url: `https://t.me/${botUsername}?start=${token}`, expiresIn: TELEGRAM_LINK_TTL_SECONDS };
    },
  });

  api.route({
    method: "post",
    path: "/auth/telegram/disconnect",
    tags: ["Telegram"],
    summary: "Stop sign-in codes in Telegram",
    description:
      "Codes stop going to Telegram at once; sign-in asks for a code again only if the admins' sign-in code switch is on (then by SMS). The bot tells the chat.",
    access: "authenticated",
    response: { status: 200, description: "Disconnected (or never connected).", schema: S.TelegramStatus },
    errors: [401],
    handler: async ({ user }) => {
      const connection = await prisma.telegramSignIn.findUnique({ where: { userId: user.id }, include: { user: { select: { phone: true } } } });
      if (connection) {
        const { count } = await prisma.telegramSignIn.deleteMany({ where: { id: connection.id } });
        console.info(`[auth] telegram disconnected user=${user.id}`);
        // Best effort: the codes have stopped either way.
        if (count > 0) {
          await telegram
            .send(connection.chatId, disconnectedNotice(connection.language, maskTarget(connection.user.phone)), {
              purpose: "telegram_notice",
              userId: user.id,
              confidential: false,
            })
            .catch((error: unknown) => console.warn(`[auth] telegram notice not sent user=${user.id} error=${error instanceof Error ? error.name : "unknown"}`));
        }
      }
      return status(user.id);
    },
  });
}
