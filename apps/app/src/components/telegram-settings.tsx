"use client";

import { TelegramSection, type TelegramView } from "@stroybazaar/ui";
import { telegramDisconnect, telegramLink, telegramStatus } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** Sign-in codes in Telegram: connect, see, disconnect. */
export function TelegramSettings({ view }: { view: TelegramView }) {
  const { t } = useI18n();
  return <TelegramSection t={t} view={view} link={telegramLink} check={telegramStatus} disconnect={telegramDisconnect} />;
}
