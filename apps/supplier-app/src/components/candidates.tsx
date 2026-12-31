"use client";

import type { DeliveryApi } from "@stroybazaar/api-client";
import { CandidateList, SubmitButton } from "@stroybazaar/ui";
import { chooseDriver } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

/** The drivers asking for the supplier's load. */
export function Candidates({
  loadId,
  supplierId,
  ...list
}: {
  candidates: DeliveryApi["LoadCandidate"][];
  texts: Record<string, { arriveAt: string; vehicle: string }>;
  loadId: string;
  supplierId: string;
}) {
  const { t } = useI18n();
  return (
    <CandidateList
      {...list}
      t={t}
      choose={(requestId) => (
        <ActionForm action={chooseDriver} className="space-y-2" successMessage={false}>
          <input type="hidden" name="supplierId" value={supplierId} />
          <input type="hidden" name="loadId" value={loadId} />
          <input type="hidden" name="requestId" value={requestId} />
          <SubmitButton size="sm">{t("delivery.choose")}</SubmitButton>
        </ActionForm>
      )}
    />
  );
}
