import { Alert, Card, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { PaymentsHeader, Unreachable } from "@/components/payment-ui";
import { savePaymentSettings } from "@/lib/actions";
import { payments, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("payments.tab.settings") };
}

function Switch({ name, on, label, hint }: { name: string; on: boolean; label: string; hint: string }) {
  return (
    <label className="flex gap-3">
      <input type="checkbox" name={name} defaultChecked={on} className="mt-1 h-4 w-4 accent-stone-900" />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-stone-600">{hint}</span>
      </span>
    </label>
  );
}

export default async function PaymentSettingsPage() {
  const [{ t, dateTime }, settings] = await Promise.all([
    getI18n(),
    unwrap((await payments()).GET("/admin/payment-settings")).catch((error: unknown) => (console.error(error), null)),
  ]);
  const assistant = settings?.prices.find((p) => p.feature === "assistant");
  return (
    <>
      <PaymentsHeader current="settings" t={t} />
      {!settings ? (
        <Unreachable t={t} />
      ) : (
        <Card className="max-w-3xl p-6">
          <ActionForm action={savePaymentSettings} keepInput className="space-y-5">
            {!settings.setUp && <Alert tone="warning">{t("paySettings.notSetUp")}</Alert>}
            <p className="text-sm text-stone-600">{t("paySettings.hint")}</p>
            <Switch name="adsOn" on={settings.adsOn} label={t("paySettings.ads")} hint={t("paySettings.adsHint")} />
            <Switch name="premiumOn" on={settings.premiumOn} label={t("paySettings.premium")} hint={t("paySettings.premiumHint")} />
            <Switch name="assistantOn" on={assistant?.on ?? true} label={t("paySettings.assistantOn")} hint={t("paySettings.assistantOnHint")} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("paySettings.price")}>
                <input name="price" type="number" min="0" max="1000000" step="0.01" required defaultValue={assistant?.price ?? 0} className={inputClass} />
              </Field>
              <Field label={t("paySettings.passUsd")}>
                <input name="passUsd" type="number" min="0.01" max="1000" step="0.01" required defaultValue={settings.passUsd} className={inputClass} />
              </Field>
              <Field label={t("paySettings.trialDays")}>
                <input name="trialDays" type="number" min="0" max="365" step="1" required defaultValue={settings.trialDays} className={inputClass} />
              </Field>
            </div>
            <p className="text-sm text-stone-600">{t("paySettings.passUsdHint")}</p>
            <Switch name="cardsOn" on={settings.cardsOn} label={t("paySettings.cards")} hint={t("paySettings.cardsHint")} />
            <SubmitButton>{t("common.save")}</SubmitButton>
          </ActionForm>
          {settings.updatedAt && settings.updatedBy && (
            <p className="mt-4 text-xs text-stone-500">{t("settings.updated", { when: dateTime(settings.updatedAt), who: settings.updatedBy.name ?? settings.updatedBy.phone })}</p>
          )}
        </Card>
      )}
    </>
  );
}
