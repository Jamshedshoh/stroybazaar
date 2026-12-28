import { Alert, Card, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { PromotionForm } from "@/components/promotion-form";
import { TelegramSettings } from "@/components/telegram-settings";
import { saveAuthSettings, saveCatalogSettings, telegramStatus } from "@/lib/actions";
import { admin, messages, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("settings.title") };
}

/**
 * Why SMS codes may not reach people, from message-api: only logged (no SMS provider connected), or unknown
 * (message-api didn't answer). Null when SMS go out.
 */
async function smsDeliveryWarning(): Promise<"settings.smsLog" | "settings.smsUnknown" | null> {
  try {
    const overview = await unwrap((await messages()).GET("/admin/overview"));
    return overview.channels.find((c) => c.channel === "sms")?.logOnly === false ? null : "settings.smsLog";
  } catch {
    return "settings.smsUnknown";
  }
}

export default async function SettingsPage() {
  const api = await admin();
  const [{ t, dateTime }, settings, catalog, promotion, supplierPage, smsDelivery, telegram] = await Promise.all([
    getI18n(),
    unwrap(api.GET("/settings/auth")),
    unwrap(api.GET("/settings/catalog")),
    unwrap(api.GET("/settings/promotion")),
    unwrap(api.GET("/suppliers", { params: { query: { pageSize: 100 } } })),
    smsDeliveryWarning(),
    telegramStatus(),
  ]);
  // Every supplier to pick from, plus chosen ones beyond the first page.
  const suppliers = new Map(supplierPage.items.map((s) => [s.id, { id: s.id, name: s.name, status: s.status }]));
  for (const flag of promotion.flags) for (const s of flag.suppliers) if (!suppliers.has(s.id)) suppliers.set(s.id, s);
  const changed = (s: { updatedAt: string | null; updatedBy: { name: string | null; phone: string } | null }) =>
    s.updatedAt && s.updatedBy && (
      <p className="mt-4 text-xs text-stone-500">{t("settings.updated", { when: dateTime(s.updatedAt), who: s.updatedBy.name ?? s.updatedBy.phone })}</p>
    );
  const switches = [
    { name: "signUpCode", label: t("settings.signUpCode"), hint: t("settings.signUpCodeHint"), checked: settings.signUpCode },
    { name: "signInCode", label: t("settings.signInCode"), hint: t("settings.signInCodeHint"), checked: settings.signInCode },
  ];
  // Unverified accounts are only asked for a code when the sign-up code is on and the every-sign-in one is off.
  const catchUp = settings.signUpCode && !settings.signInCode && settings.unverifiedUsers > 0;

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title={t("settings.title")} />
      {/* The signed-in admin's own account; left out when auth-api couldn't say. */}
      {telegram && (
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t("settings.yourAccount")}</h2>
          <TelegramSettings view={telegram} />
        </Card>
      )}
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-semibold">{t("settings.signIn")}</h2>
        <p className="mb-5 text-sm text-stone-600">{t("settings.intro")}</p>
        <ActionForm action={saveAuthSettings} className="space-y-5">
          {switches.map((s) => (
            <label key={s.name} className="flex gap-3">
              <input type="checkbox" name={s.name} defaultChecked={s.checked} className="mt-1 h-4 w-4 accent-stone-900" />
              <span>
                <span className="block font-medium">{s.label}</span>
                <span className="block text-sm text-stone-600">{s.hint}</span>
              </span>
            </label>
          ))}
          {catchUp && <p className="text-sm text-stone-700">{t("settings.unverified", { n: settings.unverifiedUsers })}</p>}
          {smsDelivery && <Alert tone="warning">{t(smsDelivery)}</Alert>}
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
        {changed(settings)}
      </Card>
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-semibold">{t("settings.catalog")}</h2>
        <p className="mb-5 text-sm text-stone-600">{t("settings.catalogIntro")}</p>
        <ActionForm action={saveCatalogSettings} className="space-y-5">
          <label className="flex gap-3">
            <input type="checkbox" name="showEmptyBranches" defaultChecked={catalog.showEmptyBranches} className="mt-1 h-4 w-4 accent-stone-900" />
            <span>
              <span className="block font-medium">{t("settings.showEmpty")}</span>
              <span className="block text-sm text-stone-600">{t("settings.showEmptyHint")}</span>
            </span>
          </label>
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
        {changed(catalog)}
      </Card>
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-semibold">{t("promotion.title")}</h2>
        <p className="mb-5 text-sm text-stone-600">{t("promotion.intro")}</p>
        <PromotionForm settings={promotion} suppliers={[...suppliers.values()].sort((a, b) => a.name.localeCompare(b.name))} />
        {changed(promotion)}
      </Card>
    </div>
  );
}
