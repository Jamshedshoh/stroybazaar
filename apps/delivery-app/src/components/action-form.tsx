"use client";

import { Alert } from "@stroybazaar/ui";
import { startTransition, useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/**
 * A form bound to a server action, showing its error or "Saved". It is sent by hand, because React clears a form
 * after its action, and what a driver typed must stay when it is refused.
 */
export function ActionForm({
  action,
  children,
  className,
  savedMessage = false,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  savedMessage?: boolean;
}) {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => formAction(form));
      }}
    >
      <fieldset disabled={pending} aria-busy={pending} className={className}>
        {children}
        {state.error && <Alert>{state.error}</Alert>}
        {state.ok && savedMessage && <Alert tone="success">{t("common.saved")}</Alert>}
      </fieldset>
    </form>
  );
}
