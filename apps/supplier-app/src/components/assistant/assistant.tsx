"use client";

import { attemptFor, endsSoon, newlyDone, nextPoll, pageOf, startersFor, type SendAttempt } from "@stroybazaar/shared";
import { Alert, buttonClass, cx } from "@stroybazaar/ui";
import { MessageCircle, Plus, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n-provider";
import { ask, AssistantError, type Availability, type CardRow, type Conversation } from "./client";
import { Composer, type SendResult } from "./composer";
import { Messages } from "./messages";

const PRIVACY_KEY = "sb_assistant_privacy";
const seenPrivacy = () => {
  try {
    return localStorage.getItem(PRIVACY_KEY) === "1";
  } catch {
    return false;
  }
};

/** The site with the assistant's button, and its panel on the right once opened. Lives in the layout, so it stays open between pages. */
export function Assistant({ supplierId, children }: { supplierId: string; children: React.ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    // The button is shown again first.
    requestAnimationFrame(() => button.current?.focus());
  }, []);

  return (
    <>
      <div className={cx(open && "xl:pr-[400px]")}>{children}</div>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        className={cx(buttonClass(), "fixed right-4 bottom-4 z-30 rounded-full shadow-lg", open && "invisible")}
      >
        <MessageCircle className="h-5 w-5" /> {t("assistant.open")}
      </button>
      {/* Hidden rather than removed: what was being written stays. */}
      <Panel supplierId={supplierId} open={open} onClose={close} />
    </>
  );
}

function Panel({ supplierId, open, onClose }: { supplierId: string; open: boolean; onClose: () => void }) {
  const { t, locale, money, date } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const page = pageOf(pathname);
  const panel = useRef<HTMLElement>(null);

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState(true);
  const [announced, setAnnounced] = useState("");
  // The chat on the screen. An answer about another one, asked for before [+], is dropped.
  const current = useRef<Conversation | null>(null);
  const chosenNew = useRef(false);

  const show = useCallback(
    (next: Conversation | null) => {
      const before = current.current;
      current.current = next;
      setConversation(next);
      if (!next) return;
      if (newlyDone(before, next).length) router.refresh();
      const last = next.messages.at(-1);
      if (before?.id === next.id && last?.from === "assistant" && last.id !== before.messages.at(-1)?.id) setAnnounced(last.text);
    },
    [router],
  );

  const explain = useCallback(
    (error: unknown) => {
      const code = error instanceof AssistantError ? error.code : "OFFLINE";
      if (code === "SUPPLIER_SWITCHED") return t("common.supplierSwitched");
      if (code === "UNAUTHORIZED") return t("assistant.signIn");
      if (code === "ASSISTANT_BUSY") return t("assistant.busy");
      if (code === "OFFLINE" || code === "ASSISTANT_UNREACHABLE") return t("assistant.off.unreachable");
      return t("assistant.notSent");
    },
    [t],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setProblem(null);
    const shown = current.current;
    try {
      const [state, latest] = await Promise.all([
        ask<Availability>("assistant", supplierId),
        shown ? ask<Conversation>(`conversations/${shown.id}`, supplierId) : chosenNew.current ? null : ask<Conversation | null>("conversations/latest", supplierId),
      ]);
      setAvailability(state);
      if (current.current?.id === shown?.id && latest && !(chosenNew.current && !shown)) show(latest);
    } catch (error) {
      setProblem(explain(error));
    } finally {
      setLoading(false);
    }
  }, [supplierId, show, explain]);

  useEffect(() => {
    if (!open) return;
    setPrivacy(seenPrivacy());
    panel.current?.focus();
    void load();
  }, [open, load]);

  // While it answers, or a card is being saved, ask how it is getting on.
  const waiting = !!conversation && (conversation.working || conversation.cards.some((card) => card.status === "saving"));
  const waitingFor = waiting ? conversation.id : null;
  useEffect(() => {
    if (!waitingFor) return;
    const startedAt = Date.now();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      timer = setTimeout(async () => {
        try {
          const next = await ask<Conversation>(`conversations/${waitingFor}`, supplierId);
          // It may have used up the day's limit: say so before the next message is written.
          const state = next.working ? null : await ask<Availability>("assistant", supplierId).catch(() => null);
          if (!stopped && state) setAvailability(state);
          if (!stopped && current.current?.id === waitingFor) show(next);
        } catch (error) {
          // A cut connection comes back; being signed out or another supplier doesn't.
          if (!stopped && error instanceof AssistantError && ["UNAUTHORIZED", "SUPPLIER_SWITCHED", "NOT_FOUND"].includes(error.code)) return setProblem(explain(error));
        }
        if (!stopped) again();
      }, nextPoll(startedAt, Date.now()));
    };
    again();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waitingFor, supplierId, show, explain]);

  const attempt = useRef<SendAttempt | null>(null);
  /** When it wasn't sent, what was written stays in the box. */
  const send = async (text: string, fileIds: string[]): Promise<SendResult> => {
    setProblem(null);
    setAnnounced("");
    const { id } = (attempt.current = attemptFor(attempt.current, text, fileIds));
    try {
      const chat = current.current ?? (await ask<Conversation>("conversations", supplierId, {}));
      current.current = chat;
      const sent = await ask<Conversation>(`conversations/${chat.id}/messages`, supplierId, { id, text, fileIds, page, locale });
      if (current.current?.id === sent.id) show(sent);
    } catch (error) {
      if (error instanceof AssistantError && error.code === "ASSISTANT_UNAVAILABLE") {
        setAvailability({ available: false, reason: (error.details?.reason as Availability["reason"]) ?? "off", premium: error.details?.premium as Availability["premium"] });
        return "notSent";
      }
      // Only the answer may have been lost, or the chat was written to from another device: look.
      await load();
      if (!current.current?.messages.some((message) => message.id === id)) {
        setProblem(explain(error));
        return error instanceof AssistantError && error.code === "UNKNOWN_FILE" ? "photosGone" : "notSent";
      }
      setProblem(null);
    }
    attempt.current = null;
    return "sent";
  };

  const startNew = () => {
    chosenNew.current = true;
    setProblem(null);
    show(null);
    panel.current?.focus();
  };

  const showCard = (card: CardRow) => {
    const chat = current.current;
    if (chat) show({ ...chat, cards: chat.cards.map((c) => (c.id === card.id ? card : c)) });
  };

  const empty = !conversation?.messages.length;
  const premium = availability?.premium;
  const needsPass = !!availability && availability.reason === "off" && premium?.state === "none";
  const off = availability && !availability.available ? availability.reason : null;

  return (
    <aside
      ref={panel}
      role="dialog"
      aria-label={t("assistant.title")}
      tabIndex={-1}
      hidden={!open}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) onClose();
      }}
      className={cx(
        "fixed inset-y-0 right-0 z-40 w-full flex-col border-stone-200 bg-stone-50 outline-none sm:w-[400px] sm:border-l sm:shadow-xl xl:shadow-none",
        open ? "flex" : "hidden",
      )}
    >
      <header className="flex items-center gap-1 border-b border-stone-200 bg-white px-4 py-3">
        <h2 className="flex-1 font-semibold">{t("assistant.title")}</h2>
        <button type="button" onClick={startNew} disabled={!conversation} aria-label={t("assistant.new")} title={t("assistant.new")} className={cx(buttonClass("ghost", "sm"), "px-2")}>
          <Plus className="h-5 w-5" />
        </button>
        <button type="button" onClick={onClose} aria-label={t("assistant.close")} title={t("assistant.close")} className={cx(buttonClass("ghost", "sm"), "px-2")}>
          <X className="h-5 w-5" />
        </button>
      </header>

      {empty ? (
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
          {loading && !availability ? <p className="text-sm text-stone-500">{t("assistant.loading")}</p> : <p className="text-sm text-stone-700">{t("assistant.hello")}</p>}
          {availability?.available && (
            <div className="flex flex-wrap gap-2">
              {startersFor(page).map((starter) => (
                <button key={starter} type="button" onClick={() => void send(t(`assistant.starter.${starter}`), [])} className={buttonClass("secondary", "sm")}>
                  {t(`assistant.starter.${starter}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <Messages conversation={conversation!} supplierId={supplierId} open={open} onCard={showCard} onStale={() => void load()} />
      )}

      <div aria-live="polite" className="sr-only">
        {announced}
      </div>

      <div className="space-y-3 border-t border-stone-200 bg-white p-3">
        {problem && (
          <div className="space-y-2">
            <Alert>{problem}</Alert>
            {!availability && !loading && (
              <button type="button" onClick={() => void load()} className={buttonClass("secondary", "sm")}>
                {t("assistant.retry")}
              </button>
            )}
          </div>
        )}
        {!privacy && (
          <div className="space-y-2 rounded-lg bg-stone-100 p-3 text-xs text-stone-700">
            <p>{t("assistant.privacy")}</p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.setItem(PRIVACY_KEY, "1");
                } catch {
                  // Private browsing: it is shown again next time.
                }
                setPrivacy(true);
              }}
              className={buttonClass("secondary", "sm")}
            >
              {t("assistant.privacyOk")}
            </button>
          </div>
        )}
        {premium?.endsAt && (premium.state === "trial" || premium.state === "pass") && (
          <p className={cx("text-xs", endsSoon(premium.endsAt) ? "font-medium text-amber-800" : "text-stone-500")}>
            {t(premium.hasPass ? "pass.pass" : "pass.trial", { date: date(premium.endsAt) })}
            {endsSoon(premium.endsAt) && (
              <>
                {" · "}
                <Link href="/payments" className="underline">
                  {t("pass.renew")}
                </Link>
              </>
            )}
          </p>
        )}
        {needsPass ? (
          <div className="space-y-2">
            <p className="text-sm text-stone-700">{t("pass.none")}</p>
            <Link href="/payments" className={cx(buttonClass(), "w-full")}>
              {t("pass.get", { price: money(premium!.price) })}
            </Link>
          </div>
        ) : off ? (
          <div className="space-y-2">
            <Alert tone="warning">{t(premium?.limitReached ? "pass.limitReached" : `assistant.off.${off}`)}</Alert>
            <Link href="/products/new" className={buttonClass("secondary", "sm")}>
              {t("assistant.byForm")}
            </Link>
          </div>
        ) : (
          <Composer supplierId={supplierId} working={!!conversation?.working} disabled={!availability} onSend={send} />
        )}
      </div>
    </aside>
  );
}
