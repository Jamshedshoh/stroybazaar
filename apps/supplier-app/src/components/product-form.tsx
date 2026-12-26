"use client";

import { missingSpecs, specsFromForm, toSubgroupField, type SupplierApi } from "@stroybazaar/api-client";
import { Alert, buttonClass, Card, Field, inputClass } from "@stroybazaar/ui";
import { specsForMove, unitChoices } from "@stroybazaar/shared";
import { Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { saveProduct, type SpecProblem } from "@/lib/actions";
import { useI18n } from "./i18n-provider";
import { ImagePicker, type ImageChoices } from "./image-picker";
import { SpecFields } from "./spec-fields";
import { SubgroupPicker } from "./subgroup-picker";

const LANGS = [
  ["ru", "field.nameRu"],
  ["tj", "field.nameTj"],
  ["en", "field.nameEn"],
] as const;

export function Localized({ name, label, value }: { name: string; label: string; value?: SupplierApi["LocalizedText"] }) {
  const { t } = useI18n();
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-stone-700">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {LANGS.map(([lang, langLabel]) => (
          <label key={lang} className="block">
            <span className="text-xs text-stone-500">{t(langLabel)}</span>
            <input name={`${name}.${lang}`} defaultValue={value?.[lang]} required className={inputClass} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const localized = (form: FormData, prefix: string) => {
  const get = (lang: string) => String(form.get(`${prefix}.${lang}`) ?? "").trim();
  return { en: get("en"), ru: get("ru"), tj: get("tj") };
};

export function ProductForm({
  supplierId,
  product,
  subgroup: initialSubgroup,
  units,
  images,
}: {
  /** The supplier this form is shown for; saving refuses if the user has switched since. */
  supplierId: string;
  product?: SupplierApi["Product"];
  /** The product's subgroup with its fields; null for a product filed before the catalog. */
  subgroup?: SupplierApi["SupplierSubgroup"] | null;
  units: SupplierApi["SellUnit"][];
  images: ImageChoices;
}) {
  const { t, text } = useI18n();
  const [tiers, setTiers] = useState<SupplierApi["WholesaleTier"][]>(product?.wholesaleTiers ?? []);
  const [subgroup, setSubgroup] = useState(initialSubgroup ?? null);
  // Only a changed catalog part is sent, so editing the price of an older product never trips over its specs.
  const [catalogChanged, setCatalogChanged] = useState(false);
  const [error, setError] = useState<string>();
  const [problems, setProblems] = useState<SpecProblem[]>([]);
  const [pending, startTransition] = useTransition();

  const chooseSubgroup = (next: SupplierApi["SupplierSubgroup"] | null) => {
    setSubgroup(next);
    setCatalogChanged(true);
    setProblems([]);
  };

  const submit = (form: FormData) => {
    setError(undefined);
    const active = form.get("active") === "on";
    // Switching a product on needs its required specs, as the API checks; a listed one stays listed.
    if (subgroup && active && !product?.active) {
      const missing = missingSpecs(subgroup.labels, specsFromForm(form, subgroup.labels));
      if (missing.length) {
        const names = missing.map((key) => text(subgroup.labels.find((l) => l.key === key)!.name));
        setError(t("products.missingToList", { labels: names.join(", ") }));
        setProblems(missing.map((label) => ({ label, code: "MISSING" })));
        return;
      }
    }
    const image = String(form.get("image") ?? "").trim();
    startTransition(async () => {
      const result = await saveProduct(
        supplierId,
        product?.id,
        {
          name: localized(form, "name"),
          attributes: localized(form, "attributes"),
          price: Number(form.get("price")),
          stock: Number(form.get("stock")),
          image: image || null,
          mediaId: String(form.get("mediaId") ?? "") || null,
          wholesaleTiers: tiers.filter((tier) => tier.minQty > 0 && tier.pricePerUnit > 0),
          active,
        },
        !product || catalogChanged ? form : null,
      );
      // On success the action redirects, so only errors come back.
      if (result?.error) setError(result.error);
      setProblems(result?.problems ?? []);
    });
  };

  // Any named field of the catalog part counts as a change; the subgroup search box has no name.
  const markCatalog = (event: React.FormEvent) => {
    if ((event.target as HTMLInputElement).name) setCatalogChanged(true);
  };

  const setTier = (index: number, patch: Partial<SupplierApi["WholesaleTier"]>) =>
    setTiers((current) => current.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)));

  return (
    // onSubmit rather than `action`: React clears a form's fields after every action, which would
    // wipe what the supplier typed whenever the save is stopped or refused.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
      className="space-y-6"
    >
      {product?.catalogNotice && <Alert tone="warning">{t("products.notice", { notice: product.catalogNotice })}</Alert>}
      {product?.incomplete && product.active && <Alert tone="warning">{t("products.incompleteListed")}</Alert>}

      <Card className="space-y-5 p-6" onChange={markCatalog}>
        <div>
          <h2 className="font-semibold">{t("field.subgroup")}</h2>
          <p className="text-sm text-stone-500">{product && !product.subgroupId ? t("products.chooseSubgroupOld") : t("subgroupPicker.hint")}</p>
        </div>
        <SubgroupPicker value={subgroup} onChange={chooseSubgroup} />
        {subgroup?.fallback && (
          <Field label={t("field.classNote")} hint={t("field.classNoteHint")}>
            <input name="classNote" required maxLength={200} defaultValue={product?.classNote ?? ""} className={inputClass} />
          </Field>
        )}
        <Field label={t("field.unit")}>
          <select name="unitId" required={!!subgroup} defaultValue={product?.unitId ?? ""} className={`${inputClass} block max-w-xs`}>
            {/* An older product has no unit from the list until it gets a subgroup; both are then required. */}
            <option value="" disabled={!!subgroup}>
              {t("specs.choose")}
            </option>
            {unitChoices(units, product?.unitId ? { id: product.unitId, name: product.unit, aliases: [] } : null).map((unit) => (
              <option key={unit.id} value={unit.id}>
                {text(unit.name)}
              </option>
            ))}
          </select>
        </Field>
        {subgroup && (
          <div className="space-y-2 border-t border-stone-100 pt-4">
            <div>
              <h3 className="font-semibold">{t("specs.title")}</h3>
              <p className="text-sm text-stone-500">{t("specs.intro")}</p>
            </div>
            {/* In another subgroup the form starts from the values it also uses and offers, as the API keeps on a move. */}
            <SpecFields
              key={subgroup.id}
              labels={subgroup.labels}
              initial={product?.subgroupId === subgroup.id ? product.specs : specsForMove(product?.specs ?? {}, subgroup.labels.map(toSubgroupField))}
              problems={problems}
            />
          </div>
        )}
      </Card>

      <Card className="space-y-5 p-6">
        <p className="text-sm text-stone-600">{t("products.localizedHint")}</p>
        <Localized name="name" label={t("field.name")} value={product?.name} />
        <Localized name="attributes" label={t("field.description")} value={product?.attributes} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("field.price")}>
            <input name="price" type="number" step="0.01" min="0.01" required defaultValue={product?.price} className={inputClass} />
          </Field>
          <Field label={t("field.stock")}>
            <input name="stock" type="number" min="0" required defaultValue={product?.stock ?? 0} className={inputClass} />
          </Field>
        </div>
        <ImagePicker supplierId={supplierId} choices={images} initial={product?.media} />
        <Field label={t("field.image")}>
          <input name="image" type="url" defaultValue={product?.image ?? ""} className={inputClass} />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={product?.active ?? true} className="mt-0.5 h-4 w-4 accent-brand-600" />
          <span>
            {t("field.active")}
            <span className="block text-xs text-stone-500">{t("field.activeHint")}</span>
          </span>
        </label>
      </Card>

      <Card className="space-y-3 p-6">
        <div>
          <h2 className="font-semibold">{t("field.tiers")}</h2>
          <p className="text-sm text-stone-500">{t("field.tiersHint")}</p>
        </div>
        {tiers.map((tier, index) => (
          <div key={index} className="flex items-end gap-2">
            <Field label={t("field.minQty")}>
              <input
                type="number"
                min="1"
                value={tier.minQty || ""}
                onChange={(e) => setTier(index, { minQty: Number(e.target.value) })}
                className={inputClass}
              />
            </Field>
            <Field label={t("field.tierPrice")}>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={tier.pricePerUnit || ""}
                onChange={(e) => setTier(index, { pricePerUnit: Number(e.target.value) })}
                className={inputClass}
              />
            </Field>
            <button
              type="button"
              onClick={() => setTiers((current) => current.filter((_, i) => i !== index))}
              className={buttonClass("ghost")}
              aria-label={t("field.removeTier")}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setTiers((current) => [...current, { minQty: 0, pricePerUnit: 0 }])}
          className={buttonClass("secondary", "sm")}
        >
          <Plus className="h-4 w-4" /> {t("field.addTier")}
        </button>
      </Card>

      {error && <Alert>{error}</Alert>}
      <button disabled={pending} className={buttonClass()}>
        {product ? t("common.save") : t("common.create")}
      </button>
    </form>
  );
}
