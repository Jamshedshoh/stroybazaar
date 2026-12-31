import type { DeliveryApi } from "@stroybazaar/api-client";
import { CITIES, cityName } from "@stroybazaar/shared";
import { Alert, Card, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { LocalizedInputs } from "@/components/console-ui";
import { DeliveryHeader } from "@/components/delivery-ui";
import { createVehicleSize, saveVehicleSize } from "@/lib/actions";
import { delivery, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("delivery.tab.prices") };
}

type T = Awaited<ReturnType<typeof getI18n>>["t"];

function SizeFields({ size, position, t }: { size?: DeliveryApi["VehicleSize"]; position: number; t: T }) {
  return (
    <>
      <LocalizedInputs name="name" label={t("delivery.vehicle")} value={size?.name} t={t} />
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t("delivery.maxKg")}>
          <input name="maxKg" type="number" min={1} max={100000} required defaultValue={size?.maxKg} className={inputClass} />
        </Field>
        <Field label={t("delivery.position")}>
          <input name="position" type="number" min={0} max={1000} required defaultValue={size?.position ?? position} className={inputClass} />
        </Field>
        <label className="flex items-center gap-2 py-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={size?.active ?? true} /> {t("delivery.active")}
        </label>
      </div>
    </>
  );
}

export default async function PricesPage() {
  const [{ t, locale }, sizes] = await Promise.all([getI18n(), unwrap((await delivery()).GET("/admin/sizes"))]);
  return (
    <>
      <DeliveryHeader current="prices" t={t} />
      <div className="space-y-4">
        {sizes.length === 0 && <Alert tone="warning">{t("delivery.noSizes")}</Alert>}
        {sizes.map((size) => (
          <Card key={size.id} className="p-5">
            <ActionForm action={saveVehicleSize} className="space-y-4">
              <input type="hidden" name="sizeId" value={size.id} />
              <SizeFields size={size} position={0} t={t} />
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-stone-700">{t("delivery.price")}</legend>
                <p className="text-xs text-stone-500">{t("delivery.pricesHint")}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CITIES.map((city) => (
                    <Field key={city} label={cityName(city, locale)}>
                      <input name={`price.${city}`} inputMode="decimal" defaultValue={size.prices.find((price) => price.city === city)?.amount} className={inputClass} />
                    </Field>
                  ))}
                </div>
              </fieldset>
              <SubmitButton>{t("common.save")}</SubmitButton>
            </ActionForm>
          </Card>
        ))}
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{t("delivery.newSize")}</h2>
          <ActionForm action={createVehicleSize} className="space-y-4">
            <SizeFields position={sizes.length + 1} t={t} />
            <SubmitButton variant="secondary">{t("common.create")}</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
