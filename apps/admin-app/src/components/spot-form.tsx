"use client";

import type { Admin } from "@stroybazaar/api-client";
import { Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { useState } from "react";
import { createSpot, updateSpot } from "@/lib/actions";
import { CATEGORY_PLACEMENTS, DEFAULT_PLACES, SPOT_PLACEMENTS } from "@/lib/promotion";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

type Prices = { places: number; priceDay: number; priceWeek: number; priceMonth: number };

function NumberFields({ values, places, onPlaces }: { values?: Prices; places?: number; onPlaces?: (n: number) => void }) {
  const { t } = useI18n();
  const price = (name: "priceDay" | "priceWeek" | "priceMonth") => (
    <Field label={t(`spots.${name}`)}>
      <input name={name} type="number" min={0} step="0.01" required defaultValue={values?.[name]} className={`${inputClass} w-32`} />
    </Field>
  );
  return (
    <>
      <Field label={t("spots.places")} hint={values ? t("spots.places.hint") : undefined}>
        {onPlaces ? (
          <input name="places" type="number" min={1} max={20} required value={places} onChange={(e) => onPlaces(Number(e.target.value))} className={`${inputClass} w-24`} />
        ) : (
          <input name="places" type="number" min={1} max={20} required defaultValue={values?.places} className={`${inputClass} w-24`} />
        )}
      </Field>
      {price("priceDay")}
      {price("priceWeek")}
      {price("priceMonth")}
    </>
  );
}

/** A new spot: a category is asked for category placements only, and places start at the placement's default. */
export function NewSpotForm({ categories }: { categories: { id: string; name: string }[] }) {
  const { t } = useI18n();
  const [placement, setPlacement] = useState<Admin["SpotPlacement"]>("homeCarousel");
  const [places, setPlaces] = useState(DEFAULT_PLACES.homeCarousel);
  return (
    <ActionForm action={createSpot} className="flex flex-wrap items-end gap-3">
      <Field label={t("spots.placement")}>
        <select
          name="placement"
          value={placement}
          onChange={(e) => {
            const next = e.target.value as Admin["SpotPlacement"];
            setPlacement(next);
            setPlaces(DEFAULT_PLACES[next]);
          }}
          className={inputClass}
        >
          {SPOT_PLACEMENTS.map((p) => (
            <option key={p} value={p}>
              {t(`placement.${p}`)}
            </option>
          ))}
        </select>
      </Field>
      {CATEGORY_PLACEMENTS.includes(placement) && (
        <Field label={t("spots.category")}>
          <select name="categoryId" required className={inputClass}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <NumberFields places={places} onPlaces={setPlaces} />
      <SubmitButton>{t("spots.create")}</SubmitButton>
    </ActionForm>
  );
}

export function EditSpotForm({ spot }: { spot: Admin["Spot"] }) {
  const { t } = useI18n();
  return (
    <ActionForm action={updateSpot} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="spotId" value={spot.id} />
      <NumberFields values={spot} />
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={spot.active} className="accent-stone-900" />
        {t("spots.active")}
      </label>
      <SubmitButton size="sm">{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}
