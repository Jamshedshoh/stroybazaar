// A product form's spec fields as the supplier API takes them. The field rules live in
// @stroybazaar/shared, which the supplier mobile app uses directly; these take the API's labels.
import { missingSpecs as missingIn, specsFromFields, type SpecSuggestion, type TypeLabel } from "@stroybazaar/shared";
import type { components } from "./generated/supplier";

type SupplierTypeLabel = components["schemas"]["SupplierTypeLabel"];

export { specsFromFields, type SpecFields, type SpecSuggestion } from "@stroybazaar/shared";

/** {@link specsFromFields} for a submitted HTML form. */
export function specsFromForm(form: FormData, labels: SupplierTypeLabel[]) {
  const fields: Record<string, string[]> = {};
  form.forEach((value, name) => {
    if (name.startsWith("spec.") || name.startsWith("suggest.")) (fields[name] ??= []).push(String(value));
  });
  return specsFromFields(fields, labels);
}

/** A type label as the shared catalog rules take it. */
export const toTypeLabel = (label: SupplierTypeLabel): TypeLabel => ({ ...label, values: label.values.map((v) => v.key) });

/** The required labels still empty, as the API will count them: a suggested value fills its label. */
export const missingSpecs = (labels: SupplierTypeLabel[], read: { specs: Record<string, unknown>; suggestions: SpecSuggestion[] }) =>
  missingIn(labels.map(toTypeLabel), read);
