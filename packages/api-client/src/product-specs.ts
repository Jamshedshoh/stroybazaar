// A product form's spec fields as the supplier API takes them. The field rules live in
// @stroybazaar/shared, which the supplier mobile app uses directly; these take the API's labels.
import { missingSpecs as missingIn, specsFromFields, type SpecSuggestion, type SubgroupField } from "@stroybazaar/shared";
import type { components } from "./generated/supplier";

type SupplierSubgroupField = components["schemas"]["SupplierSubgroupField"];

export { specsFromFields, type SpecFields, type SpecSuggestion } from "@stroybazaar/shared";

/** {@link specsFromFields} for a submitted HTML form. */
export function specsFromForm(form: FormData, labels: SupplierSubgroupField[]) {
  const fields: Record<string, string[]> = {};
  form.forEach((value, name) => {
    if (name.startsWith("spec.") || name.startsWith("suggest.")) (fields[name] ??= []).push(String(value));
  });
  return specsFromFields(fields, labels);
}

/** A subgroup's field as the shared catalog rules take it. */
export const toSubgroupField = (label: SupplierSubgroupField): SubgroupField => ({ ...label, values: label.values.map((v) => v.key) });

/** The required labels still empty, as the API will count them: a suggested value fills its label. */
export const missingSpecs = (labels: SupplierSubgroupField[], read: { specs: Record<string, unknown>; suggestions: SpecSuggestion[] }) =>
  missingIn(labels.map(toSubgroupField), read);
