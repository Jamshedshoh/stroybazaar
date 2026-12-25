"use client";

import type { SupplierApi } from "@stroybazaar/api-client";
import { buttonClass, inputClass } from "@stroybazaar/ui";
import { Search } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { loadType, searchTypes } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

type Match = SupplierApi["ProductTypeMatch"];
type ProductType = SupplierApi["SupplierProductType"];

/** Where a type sits, without the type itself: "Building materials › Cement". */
function TypePath({ path }: { path: SupplierApi["CatalogNodeRef"][] }) {
  const { text } = useI18n();
  return <span className="text-xs text-stone-500">{path.slice(0, -1).map((node) => text(node.name)).join(" › ")}</span>;
}

/**
 * Finds what a product is by name, in any language, and loads that type's labels. The choice is
 * sent as `productTypeId`.
 */
export function TypePicker({ value, onChange }: { value: ProductType | null; onChange: (type: ProductType | null) => void }) {
  const { t, text } = useI18n();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [searching, startSearch] = useTransition();
  const [loading, startLoad] = useTransition();
  const [error, setError] = useState(false);
  const latest = useRef("");

  // Searches a moment after typing stops; an older answer arriving late is dropped.
  useEffect(() => {
    const search = query.trim();
    latest.current = search;
    if (search.length < 2) {
      setMatches(null);
      return;
    }
    const timer = setTimeout(() => {
      startSearch(async () => {
        const found = await searchTypes(search);
        if (latest.current === search) setMatches(found);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (match: Match) => {
    setError(false);
    startLoad(async () => {
      const type = await loadType(match.id);
      if (!type) return setError(true);
      onChange(type);
      setQuery("");
      setMatches(null);
    });
  };

  if (value) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
        <input type="hidden" name="productTypeId" value={value.id} />
        <div className="min-w-0 flex-1">
          <div className="font-medium">{text(value.name)}</div>
          <TypePath path={value.path} />
        </div>
        <button type="button" onClick={() => onChange(null)} className={buttonClass("secondary", "sm")}>
          {t("typePicker.change")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name="productTypeId" value="" />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
        {/* No name: typing a search is not a change to the product. */}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (matches?.[0]) choose(matches[0]);
            }
          }}
          placeholder={t("typePicker.placeholder")}
          aria-label={t("field.productType")}
          className={`${inputClass} pl-9`}
        />
      </div>
      {(searching || loading) && <p className="text-xs text-stone-500">{t("typePicker.searching")}</p>}
      {error && <p className="text-xs text-red-700">{t("typePicker.gone")}</p>}
      {matches && matches.length === 0 && !searching && <p className="text-sm text-stone-500">{t("typePicker.none")}</p>}
      {matches && matches.length > 0 && (
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-lg border border-stone-200 bg-white">
          {matches.map((match) => (
            <li key={match.id}>
              <button type="button" disabled={loading} onClick={() => choose(match)} className="block w-full px-3 py-2 text-left hover:bg-brand-50 disabled:opacity-60">
                <span className="block font-medium">
                  {text(match.name)}
                  {match.fallback && <span className="ml-2 text-xs font-normal text-amber-700">{t("typePicker.other")}</span>}
                </span>
                <TypePath path={match.path} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
