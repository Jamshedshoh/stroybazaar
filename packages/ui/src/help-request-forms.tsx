"use client";

import { HELP_TEXT_MAX } from "@stroybazaar/shared";
import { useActionState } from "react";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

/** What a request form's server action answers: an error to show, or nothing (it redirects or revalidates). */
export type HelpFormState = { error?: string; ok?: boolean };
type Action = (prev: HelpFormState, form: FormData) => Promise<HelpFormState>;
type Option = { value: string; label: string };

function Hidden({ values }: { values?: Record<string, string> }) {
  return Object.entries(values ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
}

/** Topic, an optional order of the person's, and the message. The action opens the request and goes to it. */
export function NewRequestForm({
  action,
  topics,
  orders,
  hidden,
  labels,
}: {
  action: Action;
  topics: Option[];
  orders: Option[];
  hidden?: Record<string, string>;
  labels: { topic: string; order: string; noOrder: string; text: string; textHint: string; send: string };
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <Hidden values={hidden} />
      <Field label={labels.topic}>
        <select name="topic" required defaultValue={topics[0]?.value} className={inputClass}>
          {topics.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      {orders.length > 0 && (
        <Field label={labels.order}>
          <select name="orderId" defaultValue="" className={inputClass}>
            <option value="">{labels.noOrder}</option>
            {orders.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={labels.text} hint={labels.textHint}>
        <textarea name="text" required maxLength={HELP_TEXT_MAX} rows={6} className={inputClass} />
      </Field>
      {state.error && <Alert>{state.error}</Alert>}
      <SubmitButton>{labels.send}</SubmitButton>
    </form>
  );
}

/** Adds the person's message to a request; the form clears once it is sent. */
export function RequestReplyForm({
  action,
  hidden,
  labels,
}: {
  action: Action;
  hidden?: Record<string, string>;
  labels: { text: string; send: string };
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <Hidden values={hidden} />
      <Field label={labels.text}>
        <textarea name="text" required maxLength={HELP_TEXT_MAX} rows={4} className={inputClass} />
      </Field>
      {state.error && <Alert>{state.error}</Alert>}
      <SubmitButton>{labels.send}</SubmitButton>
    </form>
  );
}
