"use client";

import { Alert } from "@stroybazaar/ui";
import { startTransition, useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/**
 * A form bound to a server action, showing its error or a "Saved" message.
 * `children` is rendered inside the <form> so inputs and buttons submit with it.
 * React clears a form after its action; `keepInput` sends it by hand instead, so a refused long form keeps its text.
 */
export function ActionForm({
  action,
  children,
  className,
  successMessage = true,
  keepInput = false,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  successMessage?: boolean;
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
              const form = new FormData(event.currentTarget);
              startTransition(() => formAction(form));
            }
          : undefined
      }
    >
      {children}
      {state.error && <Alert>{state.error}</Alert>}
      {state.ok && successMessage && <Alert tone="success">{t("common.saved")}</Alert>}
    </form>
  );
}
