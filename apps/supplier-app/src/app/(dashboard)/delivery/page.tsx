import type { DeliveryApi } from "@stroybazaar/api-client";
import { Alert, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { CoveredChoice } from "@/components/covered-choice";
import { addOwnDriver, changeOwnDriver, removeOwnDriver } from "@/lib/actions";
import { getDeliverySettings, getOwnDrivers, requireSupplier } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.delivery") };
}

type T = Awaited<ReturnType<typeof getI18n>>["t"];

export default async function DeliveryPage() {
  const { supplier } = await requireSupplier("/delivery");
  const [{ t }, settings, drivers] = await Promise.all([getI18n(), getDeliverySettings(), getOwnDrivers()]);
  if (!settings || !drivers) {
    return (
      <>
        <PageHeader title={t("nav.delivery")} />
        <Alert tone="warning">{t("delivery.unavailable")}</Alert>
      </>
    );
  }
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={t("nav.delivery")} />
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">{t("covered.title")}</h2>
        <CoveredChoice settings={settings} supplierId={supplier.id} allWays />
      </Card>

      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold">{t("ownDrivers.title")}</h2>
          <p className="text-sm text-stone-600">{t("ownDrivers.hint")}</p>
        </div>
        {drivers.length === 0 && <p className="text-sm text-stone-500">{t("ownDrivers.none")}</p>}
        <ul className="divide-y divide-stone-100">
          {drivers.map((driver) => (
            <li key={driver.id} className="space-y-2 py-3 text-sm first:pt-0">
              <p>
                <span className="font-medium">{driver.name}</span> · {driver.phone} · {driver.vehicle} · {driver.plate}
              </p>
              <details>
                <summary className="cursor-pointer text-brand-700">{t("ownDrivers.edit")}</summary>
                <ActionForm key={JSON.stringify(driver)} action={changeOwnDriver} className="mt-3 space-y-3" successMessage={false} keepInput>
                  <input type="hidden" name="supplierId" value={supplier.id} />
                  <input type="hidden" name="id" value={driver.id} />
                  <DriverFields t={t} driver={driver} />
                  <SubmitButton size="sm">{t("ownDrivers.save")}</SubmitButton>
                </ActionForm>
                <ActionForm action={removeOwnDriver} className="mt-2" successMessage={false}>
                  <input type="hidden" name="supplierId" value={supplier.id} />
                  <input type="hidden" name="id" value={driver.id} />
                  <SubmitButton size="sm" variant="ghost">
                    {t("ownDrivers.remove")}
                  </SubmitButton>
                </ActionForm>
              </details>
            </li>
          ))}
        </ul>
        {/* key: the form empties once the driver is in the list. */}
        <ActionForm key={drivers.length} action={addOwnDriver} className="space-y-3 border-t border-stone-200 pt-4" successMessage={false} keepInput>
          <h3 className="text-sm font-semibold">{t("ownDrivers.add")}</h3>
          <input type="hidden" name="supplierId" value={supplier.id} />
          <DriverFields t={t} />
          <SubmitButton size="sm">{t("ownDrivers.add")}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}

function DriverFields({ t, driver }: { t: T; driver?: DeliveryApi["SavedOwnDriver"] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("ownDrivers.name")}>
        <input name="name" required maxLength={100} defaultValue={driver?.name} className={inputClass} />
      </Field>
      <Field label={t("ownDrivers.phone")}>
        <input name="phone" type="tel" required maxLength={25} pattern="\+?[0-9\s\(\)\-]{7,24}" defaultValue={driver?.phone} className={inputClass} />
      </Field>
      <Field label={t("ownDrivers.vehicle")}>
        <input name="vehicle" required maxLength={100} defaultValue={driver?.vehicle} className={inputClass} />
      </Field>
      <Field label={t("delivery.plate")}>
        <input name="plate" required maxLength={20} defaultValue={driver?.plate} className={inputClass} />
      </Field>
    </div>
  );
}
