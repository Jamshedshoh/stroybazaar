import type { DeliveryApi } from "@stroybazaar/api-client";
import { SubmitButton } from "@stroybazaar/ui";
import { saveCovered } from "@/lib/actions";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";

/** Whether the supplier covers delivery: the first thing buyers see at checkout. On the dashboard and the Delivery page. */
export async function CoveredChoice({ settings, supplierId }: { settings: DeliveryApi["DeliverySettings"]; supplierId: string }) {
  const { t } = await getI18n();
  return (
    <ActionForm key={`${supplierId}-${settings.covered}`} action={saveCovered} className="space-y-3" keepInput>
      <input type="hidden" name="supplierId" value={supplierId} />
      {(["yes", "no"] as const).map((value) => (
        <label key={value} className="flex items-start gap-3 text-sm">
          <input type="radio" name="covered" value={value} defaultChecked={settings.covered === (value === "yes")} className="mt-1 accent-brand-600" />
          <span>
            <span className="block font-medium">{t(`covered.${value}`)}</span>
            <span className="block text-stone-600">{t(`covered.${value}Hint`)}</span>
          </span>
        </label>
      ))}
      <p className="text-xs text-stone-500">{t("covered.newOrders")}</p>
      <SubmitButton size="sm">{t("settings.save")}</SubmitButton>
    </ActionForm>
  );
}
