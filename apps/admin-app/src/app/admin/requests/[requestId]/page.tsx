import type { Api, HelpApi } from "@stroybazaar/api-client";
import { HELP_TEXT_MAX } from "@stroybazaar/shared";
import { requestStamp } from "@stroybazaar/shared";
import { ArrivedMark, Badge, buttonClass, Card, cx, Field, FirstSeen, inputClass, LiveRefresh, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { OrderStatusBadge } from "@/components/console-ui";
import { REQUEST_STATUSES, RequestStatusBadge } from "@/components/request-ui";
import { checkRequest, replyToRequest, updateRequest } from "@/lib/actions";
import { help, unwrap } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";

type Params = { params: Promise<{ requestId: string }> };
type I18n = Awaited<ReturnType<typeof getI18n>>;
type Request = HelpApi["AdminHelpRequest"];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("requests.title") };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1 text-sm">
      <span className="text-stone-500">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

function PersonCard({ request, i18n: { t } }: { request: Request; i18n: I18n }) {
  const { account, telegram, supplier } = request;
  return (
    <Card className="space-y-1 p-4">
      <h2 className="mb-1 font-semibold">{t("requests.person")}</h2>
      <Row label={t("requests.col.audience")}>{t(`requests.audience.${request.audience}`)}</Row>
      {account ? (
        <>
          <Row label={t("requests.account")}>
            <Link href={`/admin/users/${account.id}`} className="hover:underline">
              {account.name ?? account.phone}
            </Link>
          </Row>
          <Row label={t("field.phone")}>{account.phone}</Row>
          {account.suppliers.length > 0 && <Row label={t("requests.staffOf")}>{account.suppliers.map((s) => s.name).join(", ")}</Row>}
        </>
      ) : (
        <p className="text-sm text-stone-500">{t("requests.noAccount")}</p>
      )}
      {supplier && <Row label={t("requests.supplier")}>{supplier.name}</Row>}
      {telegram && (
        <>
          <Row label={t("requests.telegramChat")}>
            {telegram.name}
            {telegram.username && <span className="text-stone-500"> @{telegram.username}</span>}
          </Row>
          {telegram.phone && <Row label={t("requests.telegramPhone")}>{telegram.phone}</Row>}
          {telegram.blocked && <Badge tone="danger">{t("requests.blocked")}</Badge>}
        </>
      )}
    </Card>
  );
}

function OrderCard({ order, i18n: { t, money, dateTime } }: { order: NonNullable<Request["order"]>; i18n: I18n }) {
  return (
    <Card className="space-y-1 p-4">
      <h2 className="mb-1 font-semibold">{t("requests.order")}</h2>
      <Row label={t("field.order")}>
        <span className="font-mono text-xs">#{shortId(order.id)}</span>
      </Row>
      <Row label={t("field.status")}>
        <OrderStatusBadge status={order.status as Api["OrderStatus"]} t={t} />
      </Row>
      <Row label={t("field.supplier")}>{order.supplierName}</Row>
      <Row label={t("field.total")}>{money(order.total)}</Row>
      <Row label={t("common.created")}>{dateTime(order.createdAt)}</Row>
    </Card>
  );
}

function Thread({ request, i18n: { t, dateTime } }: { request: Request; i18n: I18n }) {
  const personName = request.account?.name ?? request.telegram?.name ?? t("requests.fromPerson");
  return (
    <Card className="divide-y divide-stone-100">
      <h2 className="px-4 py-3 font-semibold">{t("requests.thread")}</h2>
      {/* The person's messages that came in after the page was opened (a check rebuilt it) get an orange edge. */}
      <FirstSeen key={request.id} ids={request.messages.map((m) => m.id)}>
        {request.messages.map((m) => (
          <ArrivedMark
            key={m.id}
            id={m.id}
            enabled={m.author === "person"}
            className={cx("space-y-1 px-4 py-3", m.author === "admin" && "bg-brand-50/60")}
          >
            <div className="flex justify-between gap-3 text-xs text-stone-500">
              <span className="font-medium text-stone-700">
                {m.author === "admin" ? (m.authorName ?? t("requests.fromAdmin")) : (m.authorName ?? personName)}
              </span>
              <span>{dateTime(m.createdAt)}</span>
            </div>
            <p className="text-sm whitespace-pre-wrap">{m.text}</p>
            {m.deliveryError && <Badge tone="danger">{t("requests.notDelivered", { reason: m.deliveryError })}</Badge>}
          </ArrivedMark>
        ))}
      </FirstSeen>
    </Card>
  );
}

export default async function RequestPage({ params }: Params) {
  const { requestId } = await params;
  const client = await help();
  const [i18n, request, assignees] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/admin/requests/{requestId}", { params: { path: { requestId } } })),
    unwrap(client.GET("/admin/assignees")),
  ]);
  const { t } = i18n;

  return (
    <>
      <PageHeader
        title={t("requests.number", { number: request.number })}
        subtitle={`${t(`requests.topic.${request.topic}`)} · ${t(`requests.source.${request.source}`)}`}
        action={
          <div className="flex items-center gap-2">
            <LiveRefresh
              stamp={requestStamp(request)}
              check={checkRequest.bind(null, request.id)}
              locale={i18n.locale}
              labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
            />
            <Link href="/admin/requests" className={buttonClass("secondary", "sm")}>
              {t("requests.back")}
            </Link>
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <Thread request={request} i18n={i18n} />
          <Card className="p-4">
            <ActionForm action={replyToRequest} className="space-y-3" successMessage>
              <input type="hidden" name="requestId" value={request.id} />
              <Field label={t("requests.reply")} hint={request.source === "telegram" ? t("requests.replyTelegram") : t("requests.replyWeb")}>
                <textarea name="text" required maxLength={HELP_TEXT_MAX} rows={5} className={inputClass} />
              </Field>
              <div className="flex flex-wrap items-end gap-3">
                <Field label={t("requests.statusAfter")}>
                  <select name="status" defaultValue="waiting" className={inputClass}>
                    {REQUEST_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`requests.status.${s}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                <SubmitButton>{t("requests.send")}</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{t("requests.manage")}</h2>
              <RequestStatusBadge status={request.status} t={t} />
            </div>
            {/* Keyed by what was saved: React resets a form after its action, back to the defaults it first had. */}
            <ActionForm key={`${request.status}:${request.assignee?.id ?? ""}`} action={updateRequest} className="space-y-3">
              <input type="hidden" name="requestId" value={request.id} />
              <Field label={t("field.status")}>
                <select name="status" defaultValue={request.status} className={inputClass}>
                  {REQUEST_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`requests.status.${s}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("requests.col.assignee")}>
                <select name="assigneeId" defaultValue={request.assignee?.id ?? ""} className={inputClass}>
                  <option value="">{t("requests.unassigned")}</option>
                  {assignees.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name ?? a.phone}
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton variant="secondary">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Card>
          <PersonCard request={request} i18n={i18n} />
          {request.order && <OrderCard order={request.order} i18n={i18n} />}
        </div>
      </div>
    </>
  );
}
