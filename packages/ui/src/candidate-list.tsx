"use client";

import type { DeliveryApi } from "@stroybazaar/api-client";
import { CANDIDATE_SORTS, sortCandidates, type CandidateSort, type DeliveryTexts } from "@stroybazaar/shared";
import { useState } from "react";
import { inputClass } from "./ui";

/**
 * The drivers asking for a load, with what helps choosing: rating, history and when they arrive. The supplier's and the
 * buyer's sites both use it. `texts` (by request) come from the server: many browsers can't write Tajik dates and numbers.
 */
export function CandidateList({
  candidates,
  texts,
  t,
  choose,
}: {
  candidates: DeliveryApi["LoadCandidate"][];
  texts: Record<string, { arriveAt: string; vehicle: string }>;
  t: (key: keyof DeliveryTexts, vars?: Record<string, string | number>) => string;
  /** The form that chooses this driver. */
  choose: (requestId: string) => React.ReactNode;
}) {
  const [sort, setSort] = useState<CandidateSort>("soonest");
  return (
    <div className="space-y-3">
      {candidates.length > 1 && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          {t("delivery.sort")}
          <select value={sort} onChange={(event) => setSort(event.target.value as CandidateSort)} className={`${inputClass} w-auto`}>
            {CANDIDATE_SORTS.map((value) => (
              <option key={value} value={value}>
                {t(`delivery.sort.${value}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul className="divide-y divide-stone-200">
        {sortCandidates(candidates, sort).map((c) => (
          <li key={c.requestId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {c.name} · {c.rating === null ? t("delivery.newDriver") : t("delivery.rating", { rating: c.rating, count: c.ratingCount })}
              </p>
              <p>
                {t("delivery.arriveAt")}: {texts[c.requestId]?.arriveAt}
              </p>
              <p className="text-stone-600">
                {t("delivery.history", { delivered: c.delivered, cancelled: c.cancelled, late: c.late })}
                {c.deliveredForYou > 0 && ` · ${t("delivery.forYou", { count: c.deliveredForYou })}`}
              </p>
              <p className="text-stone-600">{texts[c.requestId]?.vehicle}</p>
            </div>
            {choose(c.requestId)}
          </li>
        ))}
      </ul>
    </div>
  );
}
