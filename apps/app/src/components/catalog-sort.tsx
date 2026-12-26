"use client";

import { ArrowDownUp } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "./i18n-provider";

export function CatalogSort() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const sort = params.get("sort");
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(next.size ? "/catalog?" + next : "/catalog", { scroll: false });
  }
  const control = "flex min-w-0 items-center gap-2 rounded-xl border border-stone-300 bg-white px-2 text-xs font-medium sm:px-3 sm:text-sm";
  return (
      <label className={control}>
        <ArrowDownUp aria-hidden size={16} className="hidden shrink-0 sm:block" />
        <select aria-label={t("catalog.sort")} className="h-11 min-w-0 flex-1 bg-transparent"
          value={sort === "low" || sort === "high" ? sort : ""}
          onChange={(event) => change("sort", event.target.value)}>
          <option value="">{t("catalog.newest")}</option>
          <option value="low">{t("catalog.cheap")}</option>
          <option value="high">{t("catalog.expensive")}</option>
        </select>
      </label>
  );
}
