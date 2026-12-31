"use client";

import type { Admin } from "@stroybazaar/api-client";
import { cx, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { useState } from "react";
import { savePromotionSettings } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

type Supplier = { id: string; name: string; status: Admin["SupplierStatus"] };
const MODES: Admin["FeatureMode"][] = ["off", "chosen", "all"];
/** Saved with the promotion switches, shown in a card of its own. */
const isDelivery = (flag: { key: Admin["FeatureKey"] }) => flag.key === "delivery";

/**
 * One row per switch: Off / Chosen suppliers / All verified suppliers. The supplier list stays in the
 * form (hidden) for the other modes, so switching to All and back keeps the picked suppliers.
 */
function FlagRow({ flag, suppliers }: { flag: Admin["PromotionSettings"]["flags"][number]; suppliers: Supplier[] }) {
  const { t } = useI18n();
  const [mode, setMode] = useState(flag.mode);
  const picked = new Set(flag.suppliers.map((s) => s.id));
  return (
    <fieldset className="space-y-2 border-t border-stone-200 pt-4 first:border-t-0 first:pt-0">
      <input type="hidden" name="flagKey" value={flag.key} />
      <legend className="font-medium">{t(`feature.${flag.key}`)}</legend>
      <p className="text-sm text-stone-600">{t(`feature.${flag.key}.hint`)}</p>
      <div className="flex flex-wrap gap-4">
        {MODES.map((m) => (
          <label key={m} className="flex items-center gap-2 text-sm">
            <input type="radio" name={`mode.${flag.key}`} value={m} checked={mode === m} onChange={() => setMode(m)} className="accent-stone-900" />
            {t(`featureMode.${m}`)}
          </label>
        ))}
      </div>
      <div className={cx("max-h-48 space-y-1 overflow-y-auto rounded-lg border border-stone-200 p-3", mode !== "chosen" && "hidden")}>
        {suppliers.length === 0 && <p className="text-sm text-stone-500">{t("promotion.noSuppliers")}</p>}
        {suppliers.map((s) => (
          <label key={s.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={`suppliers.${flag.key}`} value={s.id} defaultChecked={picked.has(s.id)} className="accent-stone-900" />
            <span>{s.name}</span>
            <span className={cx("text-xs", s.status === "suspended" ? "text-red-600" : "text-stone-500")}>{t(`supplierStatus.${s.status}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Which suppliers may ask for StroyBazaar drivers. */
export function DeliverySwitchForm({ settings, suppliers }: { settings: Admin["PromotionSettings"]; suppliers: Supplier[] }) {
  const { t } = useI18n();
  const flag = settings.flags.find(isDelivery);
  if (!flag) return null;
  return (
    <ActionForm action={savePromotionSettings} className="space-y-5">
      <FlagRow flag={flag} suppliers={suppliers} />
      <SubmitButton>{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}

export function PromotionForm({ settings, suppliers }: { settings: Admin["PromotionSettings"]; suppliers: Supplier[] }) {
  const { t } = useI18n();
  return (
    <ActionForm action={savePromotionSettings} className="space-y-5">
      {settings.flags.filter((flag) => !isDelivery(flag)).map((flag) => (
        <FlagRow key={flag.key} flag={flag} suppliers={suppliers} />
      ))}
      <div className="space-y-4 border-t border-stone-200 pt-4">
        <Field label={t("promotion.maxDiscount")} hint={t("promotion.maxDiscountHint")}>
          <input type="number" name="maxDiscountPercent" min={1} max={90} required defaultValue={settings.maxDiscountPercent} className={cx(inputClass, "w-28")} />
        </Field>
      </div>
      <SubmitButton>{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}
