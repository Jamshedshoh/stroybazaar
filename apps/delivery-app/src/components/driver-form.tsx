"use client";

import type { DeliveryApi } from "@stroybazaar/api-client";
import { CITIES, cityName } from "@stroybazaar/shared";
import { Alert, buttonClass, cx, Field, inputClass, shrinkPhoto, SubmitButton } from "@stroybazaar/ui";
import { useState } from "react";
import { saveDriver, uploadPhoto } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

function PhotoField({ name, label, value }: { name: string; label: string; value?: string }) {
  const { t } = useI18n();
  const [id, setId] = useState(value ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const form = new FormData();
      form.set("file", await shrinkPhoto(file), "photo.jpg");
      const result = await uploadPhoto(form);
      if (result.id) setId(result.id);
      else setError(result.error ?? t("common.error"));
    } catch {
      setError(t("apply.photoBroken"));
    } finally {
      setBusy(false);
      input.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <input type="hidden" name={name} value={id} />
      {/* Private photo, served by our own route: next/image would cache it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {id && <img src={`/photos/${id}`} alt={label} className="max-h-48 rounded-lg bg-stone-100 object-contain" />}
      <label className={cx(buttonClass("secondary", "sm"), "relative w-full cursor-pointer focus-within:ring-2 focus-within:ring-brand-500")}>
        {busy ? t("apply.uploading") : t("apply.choose")}
        <input type="file" accept="image/*" aria-label={label} disabled={busy} className="absolute inset-0 cursor-pointer opacity-0" onChange={(event) => void pick(event.currentTarget)} />
      </label>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

/** Applying to drive, or changing the details later. */
export function DriverForm({ driver, sizes }: { driver: DeliveryApi["Driver"] | null; sizes: DeliveryApi["VehicleSizeRef"][] }) {
  const { t, text, locale } = useI18n();
  // A size no longer offered stays selectable for the driver who has it.
  const options = driver && !sizes.some((size) => size.id === driver.size.id) ? [driver.size, ...sizes] : sizes;
  return (
    <ActionForm action={saveDriver} className="space-y-5" savedMessage>
      <Field label={t("apply.name")}>
        <input name="name" required maxLength={100} autoComplete="name" defaultValue={driver?.name} className={inputClass} />
      </Field>
      <Field label={t("apply.size")}>
        <select name="sizeId" required defaultValue={driver?.size.id ?? ""} className={inputClass}>
          <option value="" disabled>
            {t("apply.choose")}
          </option>
          {options.map((size) => (
            <option key={size.id} value={size.id}>
              {/* No number(): browsers without Tajik would write it differently from the server. */}
              {`${text(size.name)} (${t("delivery.upTo", { kg: size.maxKg })})`}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("apply.capacity")}>
          <input name="capacityKg" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={driver?.capacityKg} className={inputClass} />
        </Field>
        <Field label={t("delivery.plate")}>
          <input name="plate" required maxLength={20} autoCapitalize="characters" defaultValue={driver?.plate} className={inputClass} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-stone-700">{t("apply.cities")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {CITIES.map((city) => (
            <label key={city} className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm">
              <input type="checkbox" name="cities" value={city} defaultChecked={driver?.cities.includes(city)} /> {cityName(city, locale)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <PhotoField name="licencePhotoId" label={t("apply.licence")} value={driver?.licencePhotoId} />
        <PhotoField name="vehiclePhotoId" label={t("apply.vehiclePhoto")} value={driver?.vehiclePhotoId} />
      </div>
      <p className="text-xs text-stone-500">{t("apply.photoPrivate")}</p>
      {driver?.status === "approved" && <Alert tone="warning">{t("apply.recheck")}</Alert>}
      <SubmitButton className="w-full">{t(driver ? "apply.save" : "apply.send")}</SubmitButton>
    </ActionForm>
  );
}
