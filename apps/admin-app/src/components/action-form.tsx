"use client";

import { Alert, SubmitButton } from "@stroybazaar/ui";
import { startTransition, useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/**
 * A form bound to a server action, showing its error or a "Saved" message (or the action's own).
 * When the action asks to confirm, a button sends the form again with `confirm=true`.
 * React clears a form after its action; `keepInput` sends it by hand instead, so a refused form keeps what was typed.
 * `children` is rendered inside the <form> so inputs and buttons submit with it.
 */
export function ActionForm({
  action,
  children,
  className,
  successMessage = true,
  confirmLabel,
  keepInput = false,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  successMessage?: boolean;
  confirmLabel?: string;
  keepInput?: boolean;
}) {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      action={formAction}
      className={className}
      aria-busy={pending}
      onSubmit={
        keepInput
          ? (event) => {
              event.preventDefault();
              if (pending) return;
              const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
              startTransition(() => formAction(form));
            }
          : undefined
      }
    >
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
