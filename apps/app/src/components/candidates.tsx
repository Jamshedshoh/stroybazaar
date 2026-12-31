"use client";

import type { DeliveryApi } from "@stroybazaar/api-client";
import { CandidateList, SubmitButton } from "@stroybazaar/ui";
import { chooseDriver } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

/** The drivers who want to bring the buyer's order. */
export function Candidates({
  orderId,
  loadId,
  ...list
}: {
  candidates: DeliveryApi["LoadCandidate"][];
  texts: Record<string, { arriveAt: string; vehicle: string }>;
  orderId: string;
  loadId: string;
}) {
  const { t } = useI18n();
  return (
    <CandidateList
      {...list}
      t={t}
      choose={(requestId) => (
        <ActionForm action={chooseDriver} className="space-y-2">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="loadId" value={loadId} />
          <input type="hidden" name="requestId" value={requestId} />
          <SubmitButton size="sm">{t("delivery.choose")}</SubmitButton>
        </ActionForm>
      )}
    />
  );
}
