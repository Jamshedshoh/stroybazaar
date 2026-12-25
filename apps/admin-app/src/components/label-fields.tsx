import type { Admin } from "@stroybazaar/api-client";
import { LABEL_UNITS, type Translator } from "@stroybazaar/shared";
import { Field, inputClass } from "@stroybazaar/ui";
import type { AdminDictionary } from "@/lib/dictionaries";

type T = Translator<AdminDictionary>["t"];

export const LABEL_FAMILIES: Admin["LabelFamily"][] = ["P1", "P2", "P3", "P4", "P5", "P6"];
export const FIELD_TYPES: Admin["LabelFieldType"][] = ["single", "multi", "number", "boolean", "text"];
export const isChoice = (fieldType: Admin["LabelFieldType"]) => fieldType === "single" || fieldType === "multi";

/** Family, field type, unit and "suppliers may suggest values", for adding or editing a label. */
export function LabelFields({ label, inUse = false, t }: { label?: Admin["AdminLabel"]; inUse?: boolean; t: T }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label={t("labels.family")}>
        <select name="family" defaultValue={label?.family ?? "P2"} className={inputClass}>
          {LABEL_FAMILIES.map((family) => (
            <option key={family} value={family}>
              {t(`family.${family}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("labels.fieldType")} hint={inUse ? t("labels.fieldTypeInUse") : undefined}>
        <select name="fieldType" defaultValue={label?.fieldType ?? "single"} className={inputClass}>
          {FIELD_TYPES.map((fieldType) => (
            <option key={fieldType} value={fieldType}>
              {t(`fieldType.${fieldType}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("labels.unit")} hint={t("labels.unitHint")}>
        <select name="unit" defaultValue={label?.unit ?? ""} className={inputClass}>
          <option value="">{t("common.none")}</option>
          {LABEL_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-start gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="allowSuggestions" defaultChecked={label?.allowSuggestions} className="mt-0.5" />
        <span>
          <span className="font-medium">{t("labels.allowSuggestions")}</span>
          <span className="block text-xs text-stone-500">{t("labels.allowSuggestionsHint")}</span>
        </span>
      </label>
    </div>
  );
}
