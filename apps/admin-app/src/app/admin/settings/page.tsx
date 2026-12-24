import { Alert, Card, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { saveAuthSettings } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("settings.title") };
}

export default async function SettingsPage() {
  const [{ t, dateTime }, settings] = await Promise.all([getI18n(), unwrap((await admin()).GET("/settings/auth"))]);
  const switches = [
    { name: "signUpCode", label: t("settings.signUpCode"), hint: t("settings.signUpCodeHint"), checked: settings.signUpCode },
    { name: "signInCode", label: t("settings.signInCode"), hint: t("settings.signInCodeHint"), checked: settings.signInCode },
  ];
  // Unverified accounts are only asked for a code when the sign-up code is on and the every-sign-in one is off.
  const catchUp = settings.signUpCode && !settings.signInCode && settings.unverifiedUsers > 0;

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title={t("settings.title")} />
      <Card className="p-6">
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
          {settings.smsDelivery === "log" && <Alert tone="warning">{t("settings.smsLog")}</Alert>}
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
        {settings.updatedAt && settings.updatedBy && (
          <p className="mt-4 text-xs text-stone-500">
            {t("settings.updated", { when: dateTime(settings.updatedAt), who: settings.updatedBy.name ?? settings.updatedBy.phone })}
          </p>
        )}
      </Card>
    </div>
  );
}
