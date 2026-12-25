"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useI18n } from "./i18n-provider";

export function MaterialSearch() {
  const { t } = useI18n();
  const params = useSearchParams();
  const catalog = usePathname() === "/catalog";
  const query = catalog ? params.get("q") : "";
  const filters = new URLSearchParams();
  if (catalog) {
    for (const key of ["category", "sort", "stock", "bulk"]) {
      const value = params.get(key);
      if (value) filters.set(key, value);
    }
  }
  return (
    <form action="/catalog" role="search" className="relative flex min-w-0 flex-1 items-center rounded-xl border border-stone-300 bg-stone-50 focus-within:border-stone-700 focus-within:ring-1 focus-within:ring-stone-700">
      {Array.from(filters, ([key, value]) => <input key={key} name={key} type="hidden" value={value} />)}
      <input key={params.toString()} defaultValue={query ?? ""} name="q" aria-label={t("catalog.search")}
        placeholder=" " className="peer h-11 min-w-0 flex-1 px-2 text-sm sm:px-4" />
      <span aria-hidden className="pointer-events-none absolute left-2 hidden text-sm text-stone-600 peer-placeholder-shown:block sm:left-4">
        <span className="hidden sm:inline">{t("catalog.search")}</span>
        <span className="sm:hidden">{t("catalog.searchButton")}</span>
      </span>
      {query && <Link className="grid size-10 place-items-center text-stone-600" aria-label={t("catalog.clearSearch")}
        href={filters.size ? "/catalog?" + filters : "/catalog"}><X size={17} /></Link>}
      <button className="grid size-11 place-items-center rounded-xl hover:text-brand-700" aria-label={t("catalog.searchButton")}><Search size={21} /></button>
    </form>
  );
}
