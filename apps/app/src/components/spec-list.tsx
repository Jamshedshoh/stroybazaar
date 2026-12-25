import type { Api } from "@stroybazaar/api-client";
import { FAMILIES, type Translator } from "@stroybazaar/shared";
import type { WebDictionary } from "@/lib/dictionaries";

type Spec = Api["SpecDisplay"];

/** A spec's value as a buyer reads it: value names, a number with its unit, yes / no, or the text. */
function shown(spec: Spec, { t, text, number }: Translator<WebDictionary>) {
  if (spec.values) return spec.values.map((value) => text(value.name)).join(", ");
  if (spec.number !== undefined) return spec.unit ? `${number(spec.number)} ${spec.unit}` : number(spec.number);
  if (spec.boolean !== undefined) return t(spec.boolean ? "filters.yes" : "filters.no");
  return spec.text ?? "";
}

/** A product's specs, grouped by what they describe (identity, material, use, …) in the API's order. */
export function SpecList({ specs, i18n }: { specs: Spec[]; i18n: Translator<WebDictionary> }) {
  const { t, text } = i18n;
  const groups = FAMILIES.map((family) => ({ family, specs: specs.filter((spec) => spec.family === family) })).filter((group) => group.specs.length);
  if (groups.length === 0) return null;
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t("product.specs")}</h2>
      {groups.map((group) => (
        <div key={group.family}>
          <h3 className="mb-1 text-xs font-semibold tracking-wide text-stone-500 uppercase">{t(`specs.family.${group.family}`)}</h3>
          <dl className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm">
            {group.specs.map((spec) => (
              <div key={spec.label} className="grid grid-cols-2 gap-4 px-3 py-2">
                <dt className="text-stone-500">{text(spec.name)}</dt>
                <dd className="font-medium">{shown(spec, i18n)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
