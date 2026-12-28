import { CITIES, cityName } from "@stroybazaar/shared";
import { Card, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { PasswordSettings } from "@/components/password-settings";
import { TelegramSettings } from "@/components/telegram-settings";
import { saveCities, telegramStatus } from "@/lib/actions";
import { requireSupplier } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("settings.title") };
}

export default async function SettingsPage() {
  const [{ t, locale }, { supplier }] = await Promise.all([getI18n(), requireSupplier("/settings")]);
  const telegram = await telegramStatus();

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title={t("settings.title")} />
      <Card className="p-5">
        {/* key: after switching supplier, the boxes start from that supplier's cities. */}
        <ActionForm key={supplier.id} action={saveCities} className="space-y-4">
          <input type="hidden" name="supplierId" value={supplier.id} />
          <fieldset className="space-y-3">
            <legend className="font-semibold">{t("settings.cities")}</legend>
            <p className="text-sm text-stone-600">{t("settings.citiesHint")}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CITIES.map((city) => (
                <label key={city} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="cities"
                    value={city}
                    defaultChecked={supplier.cities.includes(city)}
                    className="h-4 w-4 accent-brand-600"
                  />
                  {cityName(city, locale)}
                </label>
              ))}
            </div>
          </fieldset>
          <SubmitButton>{t("settings.save")}</SubmitButton>
        </ActionForm>
      </Card>
      <Card className="p-5">
        <PasswordSettings />
      </Card>
      {/* Left out when auth-api couldn't say. */}
      {telegram && (
        <Card className="p-5">
          <TelegramSettings view={telegram} />
        </Card>
      )}
    </div>
  );
}
