import type { MessageApi } from "@stroybazaar/api-client";
import { MESSAGE_PURPOSES, unreachedCountries } from "@stroybazaar/shared";
import { Alert, Badge, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { EmptyRow, FilterBar, FilterSelect, Pagination, Table, Td } from "@/components/console-ui";
import { chooseOtherCountriesSms, saveMessagePrices, sendTestMessage, switchSmsProvider } from "@/lib/actions";
import { admin, messages, requireRole, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const CHANNELS: MessageApi["MessageChannel"][] = ["sms", "email", "push", "telegram"];
// A test message goes by SMS, email or push; Telegram only reaches chats connected for sign-in codes.
const TEST_CHANNELS = CHANNELS.filter((value) => value !== "telegram");
const STATUSES: MessageApi["MessageStatus"][] = ["sent", "failed", "delivered", "undelivered"];
const STATUS_TONES = { sent: "info", failed: "danger", delivered: "success", undelivered: "warning" } as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SMS_PROVIDERS = ["osonsms", "twilio", "telnyx"] as const;
const isSmsProvider = (name: string): name is (typeof SMS_PROVIDERS)[number] => (SMS_PROVIDERS as readonly string[]).includes(name);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("messages.title") };
}

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string; status?: string; purpose?: string; from?: string; to?: string; q?: string; page?: string }>;
}) {
  await requireRole(["admin"], "/admin/messages");
  const query = await searchParams;
  const channel = CHANNELS.find((value) => value === query.channel);
  const status = STATUSES.find((value) => value === query.status);
  const purpose = MESSAGE_PURPOSES.find((value) => value === query.purpose);
  const from = query.from && DAY.test(query.from) ? query.from : undefined;
  const to = query.to && DAY.test(query.to) ? query.to : undefined;
  const q = query.q?.trim() || undefined;
  const page = Math.max(1, Number(query.page) || 1);

  const client = await messages();
  const [{ t, money, dateTime }, overview, settings, log, countries] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/admin/overview")),
    unwrap(client.GET("/admin/settings")),
    unwrap(client.GET("/admin/messages", { params: { query: { channel, status, purpose, from, to, q, page, pageSize: 50 } } })),
    // The countries allowed to sign in (admin Settings), for the warning below; Tajikistan alone if admin-api fails.
    admin()
      .then(async (api) => (await unwrap(api.GET("/settings/auth"))).countries as string[])
      .catch(() => ["tj"]),
  ]);

  const sms = overview.smsProviders;
  const smsName = (name: string) => (isSmsProvider(name) ? t(`provider.${name}`) : name);
  const other = sms.otherCountries;
  // Allowed countries no SMS reaches now: none when the main provider reaches them all (Twilio, Telnyx).
  const unreached = unreachedCountries(countries, sms.reach);
  // OsonSMS reaches only Tajik numbers, so only the international providers can carry other countries.
  const otherOptions = [
    { value: "", label: t("messages.otherNone"), ready: true },
    ...sms.options.filter((o) => o.name !== "osonsms").map((o) => ({ value: o.name, label: t(`provider.${o.name}`), ready: o.ready })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={t("messages.title")} subtitle={t("messages.intro")} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {overview.channels.map((c) => (
          <Card key={c.channel} className="space-y-2 p-5">
            <p className="font-semibold">{t(`channel.${c.channel}`)}</p>
            <p className="text-sm text-stone-500">{t("messages.provider", { name: c.provider })}</p>
            <p className="text-sm text-stone-500">{t("messages.month")}</p>
            <p className="text-2xl font-semibold">{t("messages.monthCount", { n: c.month.count })}</p>
            <p className="text-sm text-stone-600">
              {t("messages.failed", { n: c.month.failed })} · {t("messages.cost")}: {money(c.month.cost)}
            </p>
            {c.logOnly && <Alert tone="warning">{t("messages.logOnly")}</Alert>}
          </Card>
        ))}
      </div>

      {sms.options.length > 0 && (
        <Card className="p-6">
          <h2 className="mb-1 text-lg font-semibold">{t("messages.smsProvider")}</h2>
          <p className="mb-5 text-sm text-stone-600">{t("messages.smsProviderIntro")}</p>
          {sms.chosen && sms.chosen !== sms.active && (
            <div className="mb-4">
              <Alert tone="warning">{t("messages.choiceNotReady", { chosen: smsName(sms.chosen), active: smsName(sms.active) })}</Alert>
            </div>
          )}
          <ActionForm action={switchSmsProvider} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              {sms.options.map((o) => (
                <label
                  key={o.name}
                  className={`flex items-start gap-3 rounded-xl border border-stone-200 p-4 ${o.ready ? "cursor-pointer hover:border-stone-400" : "opacity-60"}`}
                >
                  <input type="radio" name="provider" value={o.name} disabled={!o.ready} defaultChecked={o.name === sms.active} className="mt-1" />
                  <span className="space-y-1">
                    <span className="flex items-center gap-2 font-medium">
                      {t(`provider.${o.name}`)}
                      {o.name === sms.active && <Badge tone="success">{t("messages.providerActive")}</Badge>}
                    </span>
                    <span className="block text-sm text-stone-600">
                      {o.ready
                        ? `${t("messages.providerReady")} · ${o.balance ? money(o.balance.amount, o.balance.currency) : t("messages.balanceUnknown")}`
                        : t("messages.providerMissing", { names: o.missing.join(", ") })}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <SubmitButton>{t("messages.switch")}</SubmitButton>
          </ActionForm>
          {sms.chosen && sms.changedAt && sms.changedBy && (
            <p className="mt-4 text-xs text-stone-500">
              {t("messages.switched", { name: smsName(sms.chosen), who: sms.changedBy.name ?? sms.changedBy.phone, when: dateTime(sms.changedAt) })}
            </p>
          )}
        </Card>
      )}

      {sms.options.length > 0 && (
        <Card className="p-6">
          <h2 className="mb-1 text-lg font-semibold">{t("messages.otherTitle")}</h2>
          <p className="mb-5 text-sm text-stone-600">{t("messages.otherIntro")}</p>
          {other.chosen && !other.active && (
            <div className="mb-4">
              <Alert tone="warning">{t("messages.otherNotReady", { name: smsName(other.chosen) })}</Alert>
            </div>
          )}
          {!other.chosen && unreached.length > 0 && (
            <div className="mb-4">
              <Alert tone="warning">{t("messages.otherNoneWarning")}</Alert>
            </div>
          )}
          <ActionForm action={chooseOtherCountriesSms} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              {otherOptions.map((o) => (
                <label
                  key={o.value || "none"}
                  className={`flex items-center gap-3 rounded-xl border border-stone-200 p-4 ${o.ready ? "cursor-pointer hover:border-stone-400" : "opacity-60"}`}
                >
                  <input type="radio" name="provider" value={o.value} disabled={!o.ready} defaultChecked={o.value === (other.chosen ?? "")} />
                  <span className="font-medium">{o.label}</span>
                </label>
              ))}
            </div>
            <SubmitButton>{t("common.save")}</SubmitButton>
          </ActionForm>
          {other.changedAt && other.changedBy && (
            <p className="mt-4 text-xs text-stone-500">
              {t("messages.switched", {
                name: other.chosen ? smsName(other.chosen) : t("messages.otherNone"),
                who: other.changedBy.name ?? other.changedBy.phone,
                when: dateTime(other.changedAt),
              })}
            </p>
          )}
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-1 text-lg font-semibold">{t("messages.prices")}</h2>
          <p className="mb-5 text-sm text-stone-600">{t("messages.pricesIntro")}</p>
          <ActionForm action={saveMessagePrices} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {(["smsPartPrice", "twilioSmsPartPrice", "telnyxSmsPartPrice"] as const).map((name) => (
                <Field key={name} label={t(`messages.${name}`)}>
                  <input name={name} type="number" min="0" step="0.0001" required defaultValue={settings[name]} className={inputClass} />
                </Field>
              ))}
              <Field label={t("messages.emailPrice")}>
                <input name="emailPrice" type="number" min="0" step="0.0001" required defaultValue={settings.emailPrice} className={inputClass} />
              </Field>
            </div>
            <SubmitButton>{t("common.save")}</SubmitButton>
          </ActionForm>
          {settings.updatedAt && settings.updatedBy && (
            <p className="mt-4 text-xs text-stone-500">
              {t("settings.updated", { when: dateTime(settings.updatedAt), who: settings.updatedBy.name ?? settings.updatedBy.phone })}
            </p>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="mb-1 text-lg font-semibold">{t("messages.test")}</h2>
          <p className="mb-5 text-sm text-stone-600">{t("messages.testIntro")}</p>
          <ActionForm action={sendTestMessage} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
              <Field label={t("messages.channel")}>
                <select name="channel" defaultValue="sms" className={inputClass}>
                  {TEST_CHANNELS.map((value) => (
                    <option key={value} value={value}>
                      {t(`channel.${value}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("messages.to")} hint={t("messages.toHint")}>
                <input name="to" required placeholder="+992" className={inputClass} />
              </Field>
            </div>
            <Field label={t("messages.text")}>
              <textarea name="text" required maxLength={500} rows={2} className={inputClass} />
            </Field>
            <SubmitButton>{t("messages.testSend")}</SubmitButton>
          </ActionForm>
        </Card>
      </div>

      <section>
        <h2 className="mb-3 text-lg font-semibold">{t("messages.filters")}</h2>
        <FilterBar t={t}>
          <Field label={t("messages.search")}>
            <input name="q" defaultValue={q} placeholder="+99292" className={inputClass} />
          </Field>
          <FilterSelect
            label={t("messages.channel")}
            name="channel"
            value={channel}
            allLabel={t("common.all")}
            options={CHANNELS.map((value) => ({ value, label: t(`channel.${value}`) }))}
          />
          <FilterSelect
            label={t("field.status")}
            name="status"
            value={status}
            allLabel={t("common.all")}
            options={STATUSES.map((value) => ({ value, label: t(`messageStatus.${value}`) }))}
          />
          <FilterSelect
            label={t("messages.purpose")}
            name="purpose"
            value={purpose}
            allLabel={t("common.all")}
            options={MESSAGE_PURPOSES.map((value) => ({ value, label: t(`purpose.${value}`) }))}
          />
          <Field label={t("common.from")}>
            <input name="from" type="date" defaultValue={from} className={inputClass} />
          </Field>
          <Field label={t("common.to")}>
            <input name="to" type="date" defaultValue={to} className={inputClass} />
          </Field>
        </FilterBar>
        <Table
          head={[t("common.created"), t("messages.channel"), t("messages.to"), t("messages.purpose"), t("messages.text"), t("field.status"), t("messages.cost")]}
        >
          {log.items.length === 0 && <EmptyRow colSpan={7} t={t} text={t("messages.empty")} />}
          {log.items.map((m) => (
            <tr key={m.id}>
              <Td className="whitespace-nowrap text-stone-500">{dateTime(m.createdAt)}</Td>
              <Td>
                <span className="block">{t(`channel.${m.channel}`)}</span>
                <span className="block text-xs text-stone-500">{m.provider}</span>
              </Td>
              <Td className="whitespace-nowrap">{m.recipient}</Td>
              <Td>
                <span className="block">{t(`purpose.${m.purpose as (typeof MESSAGE_PURPOSES)[number]}`)}</span>
                <span className="block text-xs text-stone-500">{m.caller}</span>
              </Td>
              <Td className="max-w-md">
                {(m.subject ?? m.title) && <span className="block font-medium">{m.subject ?? m.title}</span>}
                <span className="block text-stone-700">{m.text}</span>
                {m.errorCode && (
                  <span className="block text-xs text-red-700">
                    {m.errorCode}
                    {m.errorMessage && `: ${m.errorMessage}`}
                  </span>
                )}
              </Td>
              <Td>
                <Badge tone={STATUS_TONES[m.status]}>{t(`messageStatus.${m.status}`)}</Badge>
              </Td>
              <Td className="whitespace-nowrap">
                {money(m.cost)}
                {m.parts > 1 && <span className="block text-xs text-stone-500">×{m.parts}</span>}
              </Td>
            </tr>
          ))}
        </Table>
        <Pagination
          page={log.page}
          pageSize={log.pageSize}
          total={log.total}
          path="/admin/messages"
          query={{ channel, status, purpose, from, to, q }}
          t={t}
        />
      </section>
    </div>
  );
}
