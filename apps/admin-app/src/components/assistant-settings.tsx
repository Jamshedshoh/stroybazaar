import type { AgentApi } from "@stroybazaar/api-client";
import { Alert, Card, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import Link from "next/link";
import { saveAssistantSettings } from "@/lib/actions";
import { assistant, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";

const MODELS: { id: AgentApi["AssistantSettings"]["model"]; name: `assistant.model.${"haiku" | "sonnet" | "opus"}` }[] = [
  { id: "claude-haiku-5-5", name: "assistant.model.haiku" },
  { id: "claude-sonnet-5-6", name: "assistant.model.sonnet" },
  { id: "claude-opus-5-6", name: "assistant.model.opus" },
];

/** The suppliers' assistant on the Settings page: switch, model, limits and what it has cost. The other settings don't wait on agent-api being up. */
export async function AssistantSettings() {
  const { t, money, dateTime } = await getI18n();
  const settings = await unwrap((await assistant()).GET("/admin/settings", { signal: AbortSignal.timeout(5000) })).catch(() => null);
  const usd = (amount: number) => money(amount, "USD");

  return (
    <Card className="p-6">
      <h2 className="mb-1 text-lg font-semibold">{t("assistant.title")}</h2>
      <p className="mb-5 text-sm text-stone-600">{t("assistant.intro")}</p>
      {!settings ? (
        <Alert tone="warning">{t("assistant.unreachable")}</Alert>
      ) : (
        <>
          <ActionForm action={saveAssistantSettings} className="space-y-5">
            {!settings.setUp && <Alert tone="warning">{t("assistant.noKey")}</Alert>}
            <label className="flex gap-3">
              <input type="checkbox" name="enabled" defaultChecked={settings.enabled} className="mt-1 h-4 w-4 accent-stone-900" />
              <span>
                <span className="block font-medium">{t("assistant.enabled")}</span>
                <span className="block text-sm text-stone-600">{t("assistant.enabledHint")}</span>
              </span>
            </label>
            <Field label={t("assistant.model")} hint={t("assistant.modelHint")}>
              {/* The key: React puts a select back to its first value after a form is sent. */}
              <select key={settings.model} name="model" defaultValue={settings.model} className={inputClass}>
                {MODELS.map((model) => (
                  <option key={model.id} value={model.id}>
                    {t(model.name)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("assistant.daily")} hint={t("assistant.dailyHint")}>
                <input name="dailyUsd" type="number" min="0" max="1000" step="0.01" required defaultValue={settings.dailyUsd} className={inputClass} />
              </Field>
              <Field label={t("assistant.monthly")} hint={t("assistant.monthlyHint")}>
                <input name="monthlyUsd" type="number" min="0" max="1000" step="0.01" required defaultValue={settings.monthlyUsd} className={inputClass} />
              </Field>
            </div>
            <Field label={t("assistant.person")} hint={t("assistant.personHint")}>
              <input name="userDailyTokens" type="number" min="1" max="10000000" step="1" required defaultValue={settings.userDailyTokens} className={inputClass} />
            </Field>
            <label className="flex gap-3">
              <input type="checkbox" name="userFreeze" defaultChecked={settings.userFreeze} className="mt-1 h-4 w-4 accent-stone-900" />
              <span>
                <span className="block font-medium">{t("assistant.freeze")}</span>
                <span className="block text-sm text-stone-600">{t("assistant.freezeHint")}</span>
              </span>
            </label>
            <SubmitButton>{t("common.save")}</SubmitButton>
          </ActionForm>
          <p className="mt-5 text-sm">{t("assistant.spent", { spent: usd(settings.monthUsd), limit: usd(settings.monthlyUsd) })}</p>
          {settings.suppliersWithPass > 0 && <p className="text-sm">{t("assistant.withPass", { n: settings.suppliersWithPass })}</p>}
          {settings.topSuppliers.length > 0 && (
            <>
              <h3 className="mt-4 mb-1 text-sm font-medium text-stone-700">{t("assistant.top")}</h3>
              <ul className="divide-y divide-stone-100 text-sm">
                {settings.topSuppliers.map((s) => (
                  <li key={s.id} className="flex justify-between gap-4 py-1.5">
                    {s.name ? (
                      <Link href={`/admin/suppliers/${s.id}`} className="hover:underline">
                        {s.name}
                      </Link>
                    ) : (
                      <span className="text-stone-500">{t("assistant.deleted")}</span>
                    )}
                    <span className="tabular-nums">{usd(s.monthUsd)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {settings.updatedAt && settings.updatedBy && (
            <p className="mt-4 text-xs text-stone-500">{t("settings.updated", { when: dateTime(settings.updatedAt), who: settings.updatedBy.name ?? settings.updatedBy.phone })}</p>
          )}
        </>
      )}
    </Card>
  );
}
