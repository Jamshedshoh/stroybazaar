import type { HelpApi } from "@stroybazaar/api-client";
import { createTranslator, type Locale } from "@stroybazaar/shared";
import Link from "next/link";
import { ArrivedMark, FirstSeen } from "./live-refresh";
import { Badge, cx, EmptyState } from "./ui";

/** Texts the request list and thread need; the buyer and supplier websites' dictionaries both have them. */
export type HelpRequestTextKey =
  | "requests.empty"
  | "requests.number"
  | "requests.unread"
  | "requests.you"
  | "requests.stroybazaar"
  | "requests.order"
  | "requests.updated"
  | "requests.viaTelegram"
  | "requests.status.new"
  | "requests.status.open"
  | "requests.status.waiting"
  | "requests.status.closed"
  | "requests.topic.order"
  | "requests.topic.account"
  | "requests.topic.products"
  | "requests.topic.other";

type T = (key: HelpRequestTextKey, vars?: Record<string, string | number>) => string;

const TONES = { new: "neutral", open: "info", waiting: "success", closed: "neutral" } as const;

export function RequestStatus({ status, t }: { status: HelpApi["HelpRequestStatus"]; t: T }) {
  return <Badge tone={TONES[status]}>{t(`requests.status.${status}`)}</Badge>;
}

const shortOrder = (id: string) => id.slice(-6).toUpperCase();

/** The person's requests, newest activity first; a reply they haven't opened is marked. */
export function RequestList({
  requests,
  locale,
  t,
  hrefFor,
}: {
  requests: HelpApi["MyHelpRequest"][];
  locale: Locale;
  t: T;
  hrefFor: (id: string) => string;
}) {
  if (requests.length === 0) return <EmptyState>{t("requests.empty")}</EmptyState>;
  const { dateTime } = createTranslator({}, locale);
  return (
    <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
      {requests.map((r) => (
        <Link key={r.id} href={hrefFor(r.id)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 transition hover:bg-stone-50">
          <div className="min-w-48 flex-1">
            <p className={cx("font-medium", r.unread && "text-stone-950")}>
              {t("requests.number", { number: r.number })} · {t(`requests.topic.${r.topic}`)}
            </p>
            <p className="text-sm text-stone-500">
              {[
                r.order && t("requests.order", { id: shortOrder(r.order.id) }),
                r.source === "telegram" && t("requests.viaTelegram"),
                t("requests.updated", { date: dateTime(r.lastMessageAt) }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {r.unread && <Badge tone="warning">{t("requests.unread")}</Badge>}
          <RequestStatus status={r.status} t={t} />
        </Link>
      ))}
    </div>
  );
}

/** A request's messages: the person's on the right, StroyBazaar's replies on the left. */
export function RequestThread({ request, locale, t }: { request: HelpApi["MyHelpRequestThread"]; locale: Locale; t: T }) {
  const { dateTime } = createTranslator({}, locale);
  // StroyBazaar's replies that came in after the page was opened (a check rebuilt it) get an orange edge.
  return (
    <FirstSeen key={request.id} ids={request.messages.map((m) => m.id)}>
      <ol className="space-y-3">
        {request.messages.map((m) => {
          const mine = m.author === "person";
          return (
            <li key={m.id} className={cx("flex", mine ? "justify-end" : "justify-start")}>
              <ArrivedMark
                id={m.id}
                enabled={!mine}
                className={cx(
                  "max-w-[85%] rounded-xl border px-4 py-3",
                  mine ? "border-brand-100 bg-brand-50" : "border-stone-200 bg-white",
                )}
              >
                <p className="mb-1 text-xs text-stone-500">
                  <span className="font-medium text-stone-700">{mine ? t("requests.you") : t("requests.stroybazaar")}</span> ·{" "}
                  {dateTime(m.createdAt)}
                </p>
                <p className="text-sm whitespace-pre-wrap">{m.text}</p>
              </ArrivedMark>
            </li>
          );
        })}
      </ol>
    </FirstSeen>
  );
}
