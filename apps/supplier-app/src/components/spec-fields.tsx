"use client";

import { missingSpecs, specsFromForm, type SupplierApi } from "@stroybazaar/api-client";
import { SPEC_TEXT_MAX } from "@stroybazaar/shared";
import { inputClass } from "@stroybazaar/ui";
import { useEffect, useRef, useState } from "react";
import type { SpecProblem } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

type Label = SupplierApi["SupplierSubgroupField"];
type Specs = SupplierApi["Product"]["specs"];

/** One list for every render: a new one each time would reset `changed` without end. */
const NO_PROBLEMS: SpecProblem[] = [];

const isChoice = (label: Label) => label.fieldType === "single" || label.fieldType === "multi";

/**
 * A subgroup's fields as form fields named `spec.<label>` (and `suggest.<label>` for a value
 * that isn't listed), read by `specsFromForm`. Required labels come first, then recommended ones,
 * then the optional ones folded away. Required labels still empty are marked as the supplier types.
 */
export function SpecFields({ labels, initial, problems = NO_PROBLEMS, narrow = false }: { labels: Label[]; initial: Specs; problems?: SpecProblem[]; /** One column whatever the window's width, for the assistant's panel. */ narrow?: boolean }) {
  const grid = narrow ? "grid gap-2" : "grid gap-2 sm:grid-cols-2";
  const { t, text, locale } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState(() => missingSpecs(labels, { specs: initial, suggestions: [] }));
  const [notNumbers, setNotNumbers] = useState<string[]>([]);
  // A problem the API found stays shown until its field is changed.
  const [changed, setChanged] = useState<Set<string>>(new Set());
  useEffect(() => setChanged(new Set()), [problems]);

  const recheck = (event: React.FormEvent<HTMLDivElement>) => {
    const name = (event.target as HTMLInputElement).name ?? "";
    const key = name.replace(/^(spec|suggest)\./, "");
    if (key !== name) setChanged((current) => new Set(current).add(key));
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = specsFromForm(new FormData(form), labels);
    setMissing(missingSpecs(labels, read));
    setNotNumbers(labels.filter((l) => l.fieldType === "number" && typeof read.specs[l.key] === "string").map((l) => l.key));
  };

  const nameOf = (key: string) => {
    const label = labels.find((l) => l.key === key);
    return label ? text(label.name) : key;
  };
  const valueName = (key: string, value: string) => {
    const found = labels.find((l) => l.key === key)?.values.find((v) => v.key === value);
    return found ? text(found.name) : value;
  };

  const field = (label: Label) => {
    const stored = initial[label.key];
    const storedList = stored === undefined ? [] : Array.isArray(stored) ? stored.map(String) : [String(stored)];
    const offered = new Set(label.values.map((v) => v.key));
    // A value no longer offered stays visible, so saving doesn't quietly drop it; the API asks for another.
    const retired = isChoice(label) ? storedList.filter((v) => !offered.has(v)) : [];
    const isMissing = missing.includes(label.key);
    // "Missing" from the API repeats the live mark, so it only shows when that mark doesn't.
    const problem = problems.find((p) => p.label === label.key && !changed.has(label.key) && !(p.code === "MISSING" && isMissing));
    const name = `spec.${label.key}`;

    let control: React.ReactNode;
    switch (label.fieldType) {
      case "single":
        control = (
          <select name={name} defaultValue={storedList[0] ?? ""} className={inputClass}>
            <option value="">{t("specs.choose")}</option>
            {label.values.map((v) => (
              <option key={v.key} value={v.key}>
                {v.status === "pending" ? t("specs.pending", { name: text(v.name) }) : text(v.name)}
              </option>
            ))}
            {retired.map((v) => (
              <option key={v} value={v}>
                {t("specs.retired", { value: v })}
              </option>
            ))}
          </select>
        );
        break;
      case "multi":
        control = (
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1">
            {[...label.values.map((v) => ({ key: v.key, label: v.status === "pending" ? t("specs.pending", { name: text(v.name) }) : text(v.name) })), ...retired.map((v) => ({ key: v, label: t("specs.retired", { value: v }) }))].map((v) => (
              <label key={v.key} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" name={name} value={v.key} defaultChecked={storedList.includes(v.key)} className="h-4 w-4 accent-brand-600" />
                {v.label}
              </label>
            ))}
          </div>
        );
        break;
      case "number":
        control = (
          <div className="flex items-center gap-2">
            <input
              name={name}
              type="text"
              inputMode="decimal"
              // Russian and Tajik write a decimal comma; either is read back.
              defaultValue={locale === "en" ? (storedList[0] ?? "") : (storedList[0] ?? "").replace(".", ",")}
              className={`${inputClass} max-w-48`}
            />
            {label.unit && <span className="text-sm text-stone-500">{label.unit}</span>}
          </div>
        );
        break;
      case "boolean":
        control = (
          <select name={name} defaultValue={stored === true ? "true" : stored === false ? "false" : ""} className={`${inputClass} block max-w-48`}>
            <option value="">{t("specs.choose")}</option>
            <option value="true">{t("specs.yes")}</option>
            <option value="false">{t("specs.no")}</option>
          </select>
        );
        break;
      case "text":
        control = <input name={name} maxLength={SPEC_TEXT_MAX} defaultValue={storedList[0] ?? ""} className={inputClass} />;
        break;
    }

    const condition = label.requirement === "conditional" && label.condition;
    return (
      <div key={label.key} className={`space-y-1.5 rounded-lg p-3 ${isMissing ? "bg-amber-50 ring-1 ring-amber-300" : ""}`}>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium text-stone-800">{text(label.name)}</span>
          {label.requirement === "required" && <span className="text-xs text-amber-700">{t("specs.required")}</span>}
          {condition && (
            <span className="text-xs text-stone-500">{t("specs.requiredWhen", { label: nameOf(condition.label), value: valueName(condition.label, condition.value) })}</span>
          )}
        </div>
        {label.description && <p className="text-xs text-stone-500">{text(label.description)}</p>}
        {control}
        {isChoice(label) && label.allowSuggestions && (
          <input name={`suggest.${label.key}`} maxLength={100} placeholder={t("specs.suggest")} title={t("specs.suggestHint")} className={`${inputClass} text-sm`} />
        )}
        {isMissing && <p className="text-xs font-medium text-amber-800">{t("specs.missing")}</p>}
        {notNumbers.includes(label.key) && <p className="text-xs text-red-700">{t("specs.notNumber")}</p>}
        {problem && <p className="text-xs text-red-700">{t(`specs.problem.${problem.code}` as "specs.problem.WRONG_TYPE")}</p>}
      </div>
    );
  };

  const required = labels.filter((l) => l.requirement === "required" || l.requirement === "conditional");
  const recommended = labels.filter((l) => l.requirement === "recommended");
  const optional = labels.filter((l) => l.requirement === "optional");

  if (labels.length === 0) return <p className="text-sm text-stone-500">{t("specs.none")}</p>;
  return (
    <div ref={ref} onChange={recheck} className="space-y-4">
      {required.length > 0 && <div className={grid}>{required.map(field)}</div>}
      {recommended.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("specs.recommended")}</h3>
          <div className={grid}>{recommended.map(field)}</div>
        </div>
      )}
      {optional.length > 0 && (
        <details open={optional.some((l) => initial[l.key] !== undefined) || problems.some((p) => optional.some((l) => l.key === p.label))} className="rounded-lg border border-stone-200">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-stone-700">{t("specs.more", { n: optional.length })}</summary>
          <div className={`${grid} p-2`}>{optional.map(field)}</div>
        </details>
      )}
    </div>
  );
}
