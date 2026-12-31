"use client";

import { Alert } from "@stroybazaar/ui";
import { startTransition, useActionState } from "react";
import type { ActionState } from "@/lib/actions";

/** A form bound to a server action, with its refusal under it. What was typed stays: React would clear the form after its action. */
export function ActionForm({ action, children, className }: { action: (prev: ActionState, form: FormData) => Promise<ActionState>; children: React.ReactNode; className?: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      action={formAction}
      className={className}
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const form = new FormData(event.currentTarget);
        startTransition(() => formAction(form));
      }}
    >
      {children}
      {state.error && <Alert>{state.error}</Alert>}
    </form>
  );
}
