// A product form's spec fields as the supplier API takes them. The supplier website and the
// supplier mobile app name their fields the same way and share these rules:
//   spec.<label>     the value: a value key, repeated for several choices; a number as typed; "true"/"false"
//   suggest.<label>  a value the supplier types when the list has nothing that fits
import { missingRequired, parseDecimal, type TypeLabel } from "@stroybazaar/shared";
import type { components } from "./generated/supplier";

type SupplierTypeLabel = components["schemas"]["SupplierTypeLabel"];
export type SpecSuggestion = { label: string; text: string };

/** Field values by name; a repeated field is a list. */
export type SpecFields = Record<string, string | string[] | undefined>;

const listOf = (value: string | string[] | undefined) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/**
 * Reads a type's labels from form fields. Empty fields are left out; a number is read with a
 * decimal comma or point, and one that isn't a number is sent as typed so the API names the label.
 * A suggestion replaces a single choice and joins several choices. Fields of other labels are ignored.
 */
export function specsFromFields(fields: SpecFields, labels: SupplierTypeLabel[]): { specs: Record<string, unknown>; suggestions: SpecSuggestion[] } {
  const specs: Record<string, unknown> = {};
  const suggestions: SpecSuggestion[] = [];
  for (const label of labels) {
    const values = listOf(fields[`spec.${label.key}`])
      .map((v) => v.trim())
      .filter(Boolean);
    const suggested = label.allowSuggestions && (label.fieldType === "single" || label.fieldType === "multi") ? listOf(fields[`suggest.${label.key}`])[0]?.trim() : "";
    if (suggested) suggestions.push({ label: label.key, text: suggested });
    const first = values[0];
    switch (label.fieldType) {
      case "single":
        if (first && !suggested) specs[label.key] = first;
        break;
      case "multi":
        if (values.length) specs[label.key] = [...new Set(values)];
        break;
      case "number":
        if (first) specs[label.key] = parseDecimal(first) ?? first;
        break;
      case "boolean":
        if (first === "true" || first === "on") specs[label.key] = true;
        else if (first === "false") specs[label.key] = false;
        break;
      case "text":
        if (first) specs[label.key] = first;
        break;
    }
  }
  return { specs, suggestions };
}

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

/**
 * The required labels still empty, as the API will count them: a suggested value fills its label.
 * For marking the form before it is sent.
 */
export function missingSpecs(labels: SupplierTypeLabel[], read: { specs: Record<string, unknown>; suggestions: SpecSuggestion[] }): string[] {
  const filled: Record<string, unknown> = { ...read.specs };
  for (const s of read.suggestions) filled[s.label] ??= s.text;
  return missingRequired(labels.map(toTypeLabel), filled as Parameters<typeof missingRequired>[1]);
}
