"use client";

import type { DeliveryApi } from "@stroybazaar/api-client";
import { CANDIDATE_SORTS, sortCandidates, type CandidateSort } from "@stroybazaar/shared";
import { inputClass, SubmitButton } from "@stroybazaar/ui";
import { useState } from "react";
import { chooseDriver } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

/**
 * The drivers asking for a load, with what helps choosing: rating, history and when they arrive.
 * `texts` (by request) come from the server: many browsers can't write Tajik dates and numbers.
 */
export function Candidates({
  candidates,
  texts,
  loadId,
  supplierId,
}: {
  candidates: DeliveryApi["LoadCandidate"][];
  texts: Record<string, { arriveAt: string; vehicle: string }>;
  loadId: string;
  supplierId: string;
}) {
  const { t } = useI18n();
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
            <ActionForm action={chooseDriver} className="space-y-2" successMessage={false}>
              <input type="hidden" name="supplierId" value={supplierId} />
              <input type="hidden" name="loadId" value={loadId} />
              <input type="hidden" name="requestId" value={c.requestId} />
              <SubmitButton size="sm">{t("delivery.choose")}</SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ul>
    </div>
  );
}
