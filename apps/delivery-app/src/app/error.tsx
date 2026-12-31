"use client";

import { buttonClass, EmptyState } from "@stroybazaar/ui";
import { useI18n } from "@/components/i18n-provider";

/** Shown when a page can't load, e.g. an API is restarting or unreachable; `reset` tries again. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <EmptyState
      action={
        <button className={buttonClass()} onClick={reset}>
          {t("common.back")}
        </button>
      }
    >
      {t("common.error")}
    </EmptyState>
  );
}
