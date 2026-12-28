"use client";

import { TELEGRAM_CHECK_MS, TELEGRAM_WAIT_MS, waitForConnection } from "@stroybazaar/shared";
import { useEffect, useRef, useState } from "react";
import { Alert, buttonClass } from "./ui";

type Translate<K extends string> = (key: K, vars?: Record<string, string | number>) => string;

/** The account's Telegram for sign-in codes, as the profile shows it. `connectedOn` comes formatted by the site. */
export type TelegramView = { available: boolean; connected: boolean; name: string | null; connectedOn: string | null };

/** Text the Telegram section needs from the site's dictionary. `telegram.connected` holds `{name}` and `{date}`. */
export type TelegramTextKey =
  | "telegram.title"
  | "telegram.intro"
  | "telegram.connect"
  | "telegram.waiting"
  | "telegram.openTelegram"
  | "telegram.connected"
  | "telegram.disconnect"
  | "telegram.disconnectConfirm"
  | "telegram.cancel"
  | "telegram.unavailable"
  | "telegram.expired"
  | "telegram.failed";

/**
 * Sign-in codes in Telegram, on each website's profile or settings page. "Connect Telegram" opens the bot through a
 * one-time link; the section then asks every 3 seconds whether Start was pressed and shows the connection without a
 * reload, giving up when the link expires. Disconnecting asks first.
 */
export function TelegramSection({
  t,
  view: initial,
  link,
  check,
  disconnect,
}: {
  t: Translate<TelegramTextKey>;
  view: TelegramView;
  /** Server action: a new link, in the site's language. */
  link: () => Promise<{ url: string } | { error: string }>;
  /** Server action: the connection now; null when it couldn't be read. */
  check: () => Promise<TelegramView | null>;
  /** Server action. */
  disconnect: () => Promise<TelegramView | { error: string }>;
}) {
  const [view, setView] = useState(initial);
  const [waitingUrl, setWaitingUrl] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "error" | "warning"; text: string } | null>(null);
  const waitRef = useRef<{ stop(): void } | null>(null);
  const checkRef = useRef(check);

  useEffect(() => {
    checkRef.current = check;
  }, [check]);
  useEffect(() => () => waitRef.current?.stop(), []);

  async function connect() {
    setBusy(true);
    setNotice(null);
    // Opened within the click, which browsers allow, and pointed at the bot once the link is made. If it was blocked,
    // the waiting state's "Open Telegram" does the same.
    const tab = window.open("", "_blank");
    let result: { url: string } | { error: string };
    try {
      result = await link();
    } catch {
      result = { error: t("telegram.failed") };
    }
    setBusy(false);
    if ("error" in result) {
      tab?.close();
      setNotice({ tone: "error", text: result.error });
      return;
    }
    if (tab) {
      tab.opener = null;
      tab.location.href = result.url;
    }
    setWaitingUrl(result.url);
    waitRef.current?.stop();
    waitRef.current = waitForConnection({
      intervalMs: TELEGRAM_CHECK_MS,
      timeoutMs: TELEGRAM_WAIT_MS,
      check: async () => {
        const now = await checkRef.current();
        if (!now?.connected) return false;
        setView(now);
        return true;
      },
      onConnected: () => setWaitingUrl(null),
      onTimeout: () => {
        setWaitingUrl(null);
        setNotice({ tone: "warning", text: t("telegram.expired") });
      },
    });
  }

  async function confirmDisconnect() {
    setBusy(true);
    setNotice(null);
    let result: TelegramView | { error: string };
    try {
      result = await disconnect();
    } catch {
      result = { error: t("telegram.failed") };
    }
    setBusy(false);
    if ("error" in result) {
      setNotice({ tone: "error", text: result.error });
      return;
    }
    setConfirming(false);
    setView(result);
  }

  let body: React.ReactNode;
  if (view.connected) {
    body = (
      <>
        <p className="text-sm text-stone-600">{t("telegram.connected", { name: view.name ?? "", date: view.connectedOn ?? "" })}</p>
        {confirming ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("telegram.disconnectConfirm")}</p>
            <div className="flex gap-2">
              <button type="button" className={buttonClass("danger", "sm")} disabled={busy} onClick={confirmDisconnect}>
                {t("telegram.disconnect")}
              </button>
              <button type="button" className={buttonClass("ghost", "sm")} disabled={busy} onClick={() => setConfirming(false)}>
                {t("telegram.cancel")}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setConfirming(true)}>
            {t("telegram.disconnect")}
          </button>
        )}
      </>
    );
  } else if (waitingUrl) {
    body = (
      <>
        <p className="text-sm text-stone-600">{t("telegram.waiting")}</p>
        <a href={waitingUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
          {t("telegram.openTelegram")}
        </a>
      </>
    );
  } else {
    body = (
      <>
        <p className="text-sm text-stone-600">{t("telegram.intro")}</p>
        {view.available ? (
          <button type="button" className={buttonClass("primary", "sm")} disabled={busy} onClick={connect}>
            {t("telegram.connect")}
          </button>
        ) : (
          <p className="text-sm text-stone-500">{t("telegram.unavailable")}</p>
        )}
      </>
    );
  }

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("telegram.title")}</h2>
      {body}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
    </section>
  );
}
