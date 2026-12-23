"use client";

import { passwordProblem } from "@stroybazaar/shared";
import { useActionState, useState } from "react";
import { SubmitButton } from "./submit-button";
import { Alert, buttonClass, cx, Field, inputClass } from "./ui";

/** Where a sign-in, or adding an email, has got to. */
export interface SignInState {
  step: "phone" | "code" | "email" | "emailCode";
  phone?: string;
  email?: string;
  error?: string;
  /** Adding an email: saved. */
  ok?: boolean;
}

/** A server action for one step; it redirects once signed in. */
export type SignInAction = (prev: SignInState, form: FormData) => Promise<SignInState>;

type Translate<K extends string> = (key: K, vars?: Record<string, string | number>) => string;

/** Text the sign-in form needs from the app's dictionary. */
export type SignInTextKey =
  | "login.usePhone"
  | "login.useEmail"
  | "login.phone"
  | "login.sendCode"
  | "login.code"
  | "login.verify"
  | "login.codeSent"
  | "login.changePhone"
  | "login.devHint"
  | "login.email"
  | "login.password"
  | "login.emailHint"
  | "login.emailCode"
  | "login.emailCodeSent"
  | "login.changeEmail";

/**
 * Sign-in for the websites: phone + SMS code, or email + password followed by an emailed code
 * (for accounts that added email sign-in). Each app passes its own server actions.
 */
export function SignInForm({
  t,
  next,
  devHint,
  requestOtp,
  verifyOtp,
  requestEmailCode,
  verifyEmailCode,
}: {
  t: Translate<SignInTextKey>;
  next: string;
  devHint: boolean;
  requestOtp: SignInAction;
  verifyOtp: SignInAction;
  requestEmailCode: SignInAction;
  verifyEmailCode: SignInAction;
}) {
  const [mode, setMode] = useState<"phone" | "email">("phone");
  return (
    <div className="space-y-5">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
        {(["phone", "email"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={mode === option}
            onClick={() => setMode(option)}
            className={cx(
              "rounded-md px-3 py-1.5 text-sm font-medium transition",
              mode === option ? "bg-white text-stone-900 shadow-sm" : "text-stone-600 hover:text-stone-900",
            )}
          >
            {t(option === "phone" ? "login.usePhone" : "login.useEmail")}
          </button>
        ))}
      </div>
      {mode === "phone" ? (
        <PhoneSignIn t={t} next={next} devHint={devHint} request={requestOtp} verify={verifyOtp} />
      ) : (
        <EmailSignIn t={t} next={next} devHint={devHint} request={requestEmailCode} verify={verifyEmailCode} />
      )}
    </div>
  );
}

type StepProps = { t: Translate<SignInTextKey>; next: string; devHint: boolean; request: SignInAction; verify: SignInAction };

function CodeField({ label, hint }: { label: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        autoFocus
        className={`${inputClass} text-center text-lg tracking-[0.5em]`}
      />
    </Field>
  );
}

function PhoneSignIn({ t, next, devHint, request, verify }: StepProps) {
  const [requestState, requestAction] = useActionState(request, { step: "phone" });
  const [verifyState, verifyAction] = useActionState(verify, { step: "code" });
  const [changing, setChanging] = useState(false);

  if (requestState.step !== "code" || changing) {
    return (
      <form action={(form) => { setChanging(false); requestAction(form); }} className="space-y-4">
        <Field label={t("login.phone")}>
          <input name="phone" type="tel" required autoComplete="tel" defaultValue={requestState.phone ?? "+992 "} className={inputClass} />
        </Field>
        {requestState.error && <Alert>{requestState.error}</Alert>}
        <SubmitButton className="w-full">{t("login.sendCode")}</SubmitButton>
      </form>
    );
  }
  return (
    <form action={verifyAction} className="space-y-4">
      <p className="text-sm text-stone-600">{t("login.codeSent", { phone: requestState.phone ?? "" })}</p>
      <input type="hidden" name="phone" value={requestState.phone} />
      <input type="hidden" name="next" value={next} />
      <CodeField label={t("login.code")} hint={devHint ? t("login.devHint") : undefined} />
      {verifyState.error && <Alert>{verifyState.error}</Alert>}
      <SubmitButton className="w-full">{t("login.verify")}</SubmitButton>
      <button type="button" onClick={() => setChanging(true)} className="w-full text-sm text-stone-600 hover:underline">
        {t("login.changePhone")}
      </button>
    </form>
  );
}

function EmailSignIn({ t, next, devHint, request, verify }: StepProps) {
  const [requestState, requestAction] = useActionState(request, { step: "email" });
  const [verifyState, verifyAction] = useActionState(verify, { step: "emailCode" });
  const [changing, setChanging] = useState(false);

  if (requestState.step !== "emailCode" || changing) {
    return (
      <form action={(form) => { setChanging(false); requestAction(form); }} className="space-y-4">
        <p className="text-sm text-stone-600">{t("login.emailHint")}</p>
        <Field label={t("login.email")}>
          <input name="email" type="email" required autoComplete="email" defaultValue={requestState.email ?? ""} className={inputClass} />
        </Field>
        <Field label={t("login.password")}>
          <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
        </Field>
        {requestState.error && <Alert>{requestState.error}</Alert>}
        <SubmitButton className="w-full">{t("login.sendCode")}</SubmitButton>
      </form>
    );
  }
  return (
    <form action={verifyAction} className="space-y-4">
      <p className="text-sm text-stone-600">{t("login.emailCodeSent", { email: requestState.email ?? "" })}</p>
      <input type="hidden" name="email" value={requestState.email} />
      <input type="hidden" name="next" value={next} />
      <CodeField label={t("login.emailCode")} hint={devHint ? t("login.devHint") : undefined} />
      {verifyState.error && <Alert>{verifyState.error}</Alert>}
      <SubmitButton className="w-full">{t("login.verify")}</SubmitButton>
      <button type="button" onClick={() => setChanging(true)} className="w-full text-sm text-stone-600 hover:underline">
        {t("login.changeEmail")}
      </button>
    </form>
  );
}

/** Text the email settings need from the app's dictionary. */
export type EmailSettingsTextKey =
  | "emailSignIn.title"
  | "emailSignIn.intro"
  | "emailSignIn.current"
  | "emailSignIn.add"
  | "emailSignIn.change"
  | "emailSignIn.cancel"
  | "emailSignIn.address"
  | "emailSignIn.sendCode"
  | "emailSignIn.codeSent"
  | "emailSignIn.code"
  | "emailSignIn.password"
  | "emailSignIn.passwordHint"
  | "emailSignIn.save"
  | "emailSignIn.saved"
  | "password.short"
  | "password.special"
  | "login.devHint";

/**
 * Adding (or changing) email sign-in on an account: the email, a code emailed to it, then a
 * password of at least 12 characters with a special character.
 */
export function EmailSettings({
  t,
  email,
  devHint,
  requestLink,
  confirmLink,
}: {
  t: Translate<EmailSettingsTextKey>;
  /** The account's current email, if it has one. */
  email: string | null;
  devHint: boolean;
  requestLink: SignInAction;
  confirmLink: SignInAction;
}) {
  // Each attempt starts from a fresh form (its own key); a successful save closes it.
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("emailSignIn.title")}</h2>
      {email && <p className="text-sm">{t("emailSignIn.current", { email })}</p>}
      {saved && !open && <Alert tone="success">{t("emailSignIn.saved")}</Alert>}
      {open ? (
        <AddEmailFlow
          key={attempt}
          t={t}
          devHint={devHint}
          requestLink={requestLink}
          confirmLink={confirmLink}
          onCancel={() => setOpen(false)}
          onSaved={() => {
            setSaved(true);
            setOpen(false);
          }}
        />
      ) : (
        <>
          {!email && <p className="text-sm text-stone-600">{t("emailSignIn.intro")}</p>}
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={() => {
              setAttempt(attempt + 1);
              setSaved(false);
              setOpen(true);
            }}
          >
            {t(email ? "emailSignIn.change" : "emailSignIn.add")}
          </button>
        </>
      )}
    </section>
  );
}

function AddEmailFlow({
  t,
  devHint,
  requestLink,
  confirmLink,
  onCancel,
  onSaved,
}: {
  t: Translate<EmailSettingsTextKey>;
  devHint: boolean;
  requestLink: SignInAction;
  confirmLink: SignInAction;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [requestState, requestAction] = useActionState(requestLink, { step: "email" });
  const [confirmState, confirmAction] = useActionState(async (prev: SignInState, form: FormData) => {
    const result = await confirmLink(prev, form);
    if (result.ok) onSaved();
    return result;
  }, { step: "emailCode" });
  const [password, setPassword] = useState("");
  const problem = password ? passwordProblem(password) : null;
  const cancel = (
    <button type="button" className={buttonClass("ghost")} onClick={onCancel}>
      {t("emailSignIn.cancel")}
    </button>
  );

  if (requestState.step !== "emailCode") {
    return (
      <form action={requestAction} className="space-y-3">
        <p className="text-sm text-stone-600">{t("emailSignIn.intro")}</p>
        <Field label={t("emailSignIn.address")}>
          <input name="email" type="email" required autoComplete="email" defaultValue={requestState.email ?? ""} className={inputClass} />
        </Field>
        {requestState.error && <Alert>{requestState.error}</Alert>}
        <div className="flex gap-2">
          <SubmitButton>{t("emailSignIn.sendCode")}</SubmitButton>
          {cancel}
        </div>
      </form>
    );
  }
  return (
    <form action={confirmAction} className="space-y-3">
      <p className="text-sm text-stone-600">{t("emailSignIn.codeSent", { email: requestState.email ?? "" })}</p>
      <input type="hidden" name="email" value={requestState.email} />
      <CodeField label={t("emailSignIn.code")} hint={devHint ? t("login.devHint") : undefined} />
      <Field label={t("emailSignIn.password")} hint={t("emailSignIn.passwordHint")}>
        <input
          name="password"
          type="password"
          required
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
      </Field>
      {problem && <Alert>{t(problem === "short" ? "password.short" : "password.special")}</Alert>}
      {confirmState.error && <Alert>{confirmState.error}</Alert>}
      <div className="flex gap-2">
        <SubmitButton disabled={Boolean(problem) || !password}>{t("emailSignIn.save")}</SubmitButton>
        {cancel}
      </div>
    </form>
  );
}
