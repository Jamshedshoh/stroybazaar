"use client";

import type { Api } from "@stroybazaar/api-client";
import { catalogQueryFromFields, type CatalogQuery, type FilterSelection } from "@stroybazaar/shared";
import { buttonClass, cx, inputClass } from "@stroybazaar/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import { catalogHref } from "@/lib/catalog";
import { useI18n } from "./i18n-provider";

type Facet = Api["Facet"];
type Picked = FilterSelection[string] | undefined;

const isRange = (value: Picked): value is { min?: number; max?: number } => typeof value === "object" && !Array.isArray(value);

/**
 * The filters for the products under a catalog node: ticked values, from–to ranges and yes / no,
 * the most used first and the rest under "More filters". Ticking a box applies it; ranges and prices
 * apply with the button or Enter. Every choice ends up in the link, so a filtered page can be shared.
 * Without JavaScript the form is sent as it is and the page turns it into the same link.
 */
export function FiltersPanel({
  nodeId,
  facets,
  selection,
  query,
}: {
  nodeId: string;
  facets: Api["CatalogFacets"];
  selection: FilterSelection;
  query: CatalogQuery;
}) {
  const { t, text, number } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // A typed-in value shows with the reader's decimal mark ("9,5" in Russian and Tajik); either mark reads back.
  const comma = number(1.5).includes(",");
  const typed = (value: number | undefined) => (value === undefined ? "" : comma ? String(value).replace(".", ",") : String(value));
  const chosen = Object.keys(selection).length > 0 || query.priceMin !== undefined || query.priceMax !== undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields: [string, string][] = [];
    new FormData(event.currentTarget).forEach((value, name) => {
      if (typeof value === "string") fields.push([name, value]);
    });
    startTransition(() => router.push(catalogHref(nodeId, catalogQueryFromFields(fields)), { scroll: false }));
  };

  const range = (names: [string, string], [min, max]: (number | undefined)[], low: number, high: number) => (
    <div className="flex items-center gap-2">
      <input
        name={names[0]}
        defaultValue={typed(min)}
        placeholder={number(low)}
        inputMode="decimal"
        aria-label={t("filters.from")}
        className={cx(inputClass, "w-full py-1.5 text-sm")}
      />
      <span className="text-stone-400">–</span>
      <input
        name={names[1]}
        defaultValue={typed(max)}
        placeholder={number(high)}
        inputMode="decimal"
        aria-label={t("filters.to")}
        className={cx(inputClass, "w-full py-1.5 text-sm")}
      />
    </div>
  );

  const facet = (f: Facet) => {
    const picked = selection[f.label];
    return (
      <fieldset key={f.label} className="space-y-2 border-t border-stone-100 pt-3">
        <legend className="text-sm font-medium">
          {text(f.name)}
          {f.kind === "range" && f.unit ? <span className="font-normal text-stone-500"> ({f.unit})</span> : null}
        </legend>
        {f.kind === "values" && (
          <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {f.options.map((option) => (
              <li key={option.value}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`v.${f.label}`}
                    value={option.value}
                    defaultChecked={Array.isArray(picked) && picked.includes(option.value)}
                    className="h-4 w-4 rounded border-stone-300 accent-brand-600"
                  />
                  <span className="flex-1">{text(option.name)}</span>
                  <span className="text-xs text-stone-400">{number(option.count)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {f.kind === "range" && range([`min.${f.label}`, `max.${f.label}`], isRange(picked) ? [picked.min, picked.max] : [], f.min, f.max)}
        {f.kind === "boolean" && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={`b.${f.label}`} value="true" defaultChecked={picked === true} className="h-4 w-4 rounded border-stone-300 accent-brand-600" />
            <span className="flex-1">{t("filters.yes")}</span>
            <span className="text-xs text-stone-400">{number(f.count)}</span>
          </label>
        )}
      </fieldset>
    );
  };

  const moreChosen = facets.more.some((f) => selection[f.label] !== undefined);

  return (
    <form
      method="get"
      action={catalogHref(nodeId)}
      onSubmit={submit}
      onChange={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.type === "checkbox") event.currentTarget.requestSubmit();
      }}
      className={cx("space-y-3", pending && "opacity-60")}
      aria-busy={pending}
    >
      <input type="hidden" name="apply" value="1" />
      {query.q && <input type="hidden" name="q" value={query.q} />}
      {query.letter && <input type="hidden" name="letter" value={query.letter} />}
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">{t("filters.title")}</h2>
        {chosen && (
          <Link href={catalogHref(nodeId, { q: query.q, letter: query.letter })} className="text-sm text-brand-700 hover:underline" scroll={false}>
            {t("filters.clear")}
          </Link>
        )}
      </div>

      {(facets.price || query.priceMin !== undefined || query.priceMax !== undefined) && (
        <fieldset className="space-y-2 border-t border-stone-100 pt-3">
          <legend className="text-sm font-medium">
            {t("filters.price")}
            {facets.price && <span className="font-normal text-stone-500"> ({t("product.perUnit", { unit: text(facets.price.unit) })})</span>}
          </legend>
          {range(["priceMin", "priceMax"], [query.priceMin, query.priceMax], facets.price?.min ?? 0, facets.price?.max ?? 0)}
        </fieldset>
      )}

      {facets.facets.map(facet)}

      {facets.more.length > 0 && (
        <details open={moreChosen} className="border-t border-stone-100 pt-3">
          <summary className="cursor-pointer text-sm font-medium text-brand-700">{t("filters.more", { count: facets.more.length })}</summary>
          <div className="mt-2 space-y-3">{facets.more.map(facet)}</div>
        </details>
      )}

      <button className={cx(buttonClass("secondary"), "w-full")} disabled={pending}>
        {t("filters.apply")}
      </button>
    </form>
  );
}
