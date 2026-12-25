"use client";

import { Alert, SubmitButton } from "@stroybazaar/ui";
import { useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/**
 * A form bound to a server action, showing its error or a "Saved" message (or the action's own).
 * When the action asks to confirm, a button sends the form again with `confirm=true`.
 * `children` is rendered inside the <form> so inputs and buttons submit with it.
 */
export function ActionForm({
  action,
  children,
  className,
  successMessage = true,
  confirmLabel,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  successMessage?: boolean;
  confirmLabel?: string;
}) {
  const { t } = useI18n();
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {children}
      {state.error && <Alert>{state.error}</Alert>}
      {state.confirm && (
        <div className="space-y-2">
          <Alert tone="warning">{state.confirm}</Alert>
          <SubmitButton name="confirm" value="true" variant="danger" size="sm">
            {confirmLabel ?? t("common.confirmAnyway")}
          </SubmitButton>
        </div>
      )}
      {state.ok && successMessage && <Alert tone="success">{state.message ?? t("common.saved")}</Alert>}
    </form>
  );
}
