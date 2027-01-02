"use client";

import { Alert, Card, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { useActionState } from "react";
import { proveNumber, sendProofCode, type ActionState } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

/** Asks for a code by SMS, then checks it: the number is theirs, so their orders can be shown. */
export function ProveForm({ phone, devHint }: { phone: string; devHint: boolean }) {
  const { t } = useI18n();
  const [sent, send] = useActionState(async (prev: ActionState) => {
    const result = await sendProofCode();
    // A code that came before still works when asking for another one fails.
    return { ...result, ok: result.ok || prev.ok };
  }, {} as ActionState);
  return (
    <Card className="space-y-4 p-5">
      <p className="text-sm text-stone-600">{sent.ok ? t("login.codeSent", { phone }) : t("prove.intro", { phone })}</p>
      {sent.ok && (
        <ActionForm action={proveNumber} className="space-y-4">
          <Field label={t("prove.code")} hint={devHint ? t("login.devHint") : undefined}>
            <input name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9 ]{6,7}" maxLength={7} className={inputClass} />
          </Field>
          <SubmitButton className="w-full">{t("prove.check")}</SubmitButton>
        </ActionForm>
      )}
      <form action={send} className="space-y-3">
        {sent.error && <Alert>{sent.error}</Alert>}
        <SubmitButton variant={sent.ok ? "ghost" : undefined} className="w-full">
          {t(sent.ok ? "login.resend" : "prove.send")}
        </SubmitButton>
      </form>
    </Card>
  );
}
