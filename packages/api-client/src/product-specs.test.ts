import { describe, expect, it } from "vitest";
import type { SupplierApi } from "./index";
import { specsFromForm } from "./product-specs";

type Label = SupplierApi["SupplierSubgroupField"];

const label = (key: string, fieldType: Label["fieldType"], extra: Partial<Label> = {}): Label => ({
  key,
  name: { en: key, ru: key, tj: key },
  description: null,
  family: "P2",
  fieldType,
  unit: fieldType === "number" ? "mm" : null,
  requirement: "optional",
  condition: null,
  values: ["steel", "copper", "floor", "wall"].map((v) => ({ key: v, name: { en: v, ru: v, tj: v }, status: "approved" as const })),
  allowSuggestions: false,
  filter: false,
  shownOnPage: true,
  sortOrder: 0,
  ...extra,
});

const form = (entries: [string, string][]) => {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
};

describe("specsFromForm", () => {
  it('specsFromForm reads single, repeated multi, boolean and "12,5" numbers', () => {
    const labels = [label("material", "single"), label("application", "multi"), label("frost", "boolean"), label("thickness", "number"), label("colour", "text")];
    const result = specsFromForm(
      form([
        ["spec.material", "steel"],
        ["spec.application", "floor"],
        ["spec.application", "wall"],
        ["spec.application", "floor"],
        ["spec.frost", "false"],
        ["spec.thickness", " 12,5 "],
        ["spec.colour", "  Sand grey "],
      ]),
      labels,
    );
    expect(result).toEqual({
      specs: { material: "steel", application: ["floor", "wall"], frost: false, thickness: 12.5, colour: "Sand grey" },
      suggestions: [],
    });

    // Empty fields are left out; a number that isn't one goes as typed, so the API names the label.
    const empty = specsFromForm(form([["spec.material", ""], ["spec.frost", ""], ["spec.thickness", "12 mm"], ["spec.colour", " "]]), labels);
    expect(empty).toEqual({ specs: { thickness: "12 mm" }, suggestions: [] });
  });

  it("specsFromForm turns a suggest.<label> text into a suggestion and leaves the spec empty", () => {
    const labels = [label("material", "single", { allowSuggestions: true }), label("application", "multi", { allowSuggestions: true })];
    const result = specsFromForm(
      form([
        ["spec.material", "steel"],
        ["suggest.material", "  Titanium "],
        ["spec.application", "floor"],
        ["suggest.application", "Facade"],
      ]),
      labels,
    );
    // A single choice is replaced by the suggestion; several choices keep the ticked ones beside it.
    expect(result).toEqual({
      specs: { application: ["floor"] },
      suggestions: [
        { label: "material", text: "Titanium" },
        { label: "application", text: "Facade" },
      ],
    });
    // A blank suggestion is no suggestion, and a label that takes none ignores the field.
    const none = specsFromForm(form([["spec.material", "steel"], ["suggest.material", " "]]), labels);
    expect(none).toEqual({ specs: { material: "steel" }, suggestions: [] });
    const refused = specsFromForm(form([["suggest.material", "Titanium"]]), [label("material", "single")]);
    expect(refused).toEqual({ specs: {}, suggestions: [] });
  });

  it("specsFromForm skips labels not in the type", () => {
    const result = specsFromForm(
      form([
        ["spec.material", "steel"],
        ["spec.grade", "m400"],
        ["suggest.grade", "M600"],
        ["name.en", "Bolt"],
      ]),
      [label("material", "single")],
    );
    expect(result).toEqual({ specs: { material: "steel" }, suggestions: [] });
  });
});
