"use client";

import { passwordProblem } from "@stroybazaar/shared";
import type { SignInState } from "@stroybazaar/api-client";
import { useActionState, useState } from "react";
import { SubmitButton } from "./submit-button";
import { Alert, buttonClass, cx, Field, inputClass } from "./ui";

export type { SignInState } from "@stroybazaar/api-client";

/** A server action for one step; it redirects once signed in. */
export type SignInAction = (prev: SignInState, form: FormData) => Promise<SignInState>;

type Translate<K extends string> = (key: K, vars?: Record<string, string | number>) => string;

/** Text the sign-in and sign-up forms need from the app's dictionary. */
export type SignInTextKey =
  | "login.usePhone"
  | "login.useEmail"
  | "login.phone"
  | "login.sendCode"
  | "login.code"
  | "login.verify"
  | "login.codeSent"
  | "login.devHint"
  | "login.email"
  | "login.password"
  | "login.emailHint"
  | "login.emailCode"
  | "login.emailCodeSent"
  | "login.changeEmail"
  | "login.forgot"
  | "login.needsPassword"
  | "login.sendSetupCode"
  | "login.newPassword"
  | "login.passwordHint"
  | "login.setPassword"
  | "login.resetIntro"
  | "login.resetSentEmail"
  | "login.resetSentSms"
  | "login.resetSave"
  | "login.back"
  | "login.codeSentTo"
  | "login.resend"
  | "password.short"
  | "password.special";

/** Buyer website only (the sign-up page and the "Sign up" link on its login form). */
export type SignUpTextKey =
  | SignInTextKey
  | "login.noAccount"
  | "login.signUp"
  | "signup.name"
  | "signup.continue"
  | "signup.create"
  | "signup.haveAccount";

/**
 * Sign-in for the websites. Phone tab: phone + password (no SMS); an account without a password
 * gets one SMS code to set one. Email tab: email + password, then an emailed code. Both offer
 * "Forgot password?". Every step posts to the app's one `signIn` server action with an `intent`.
 */
export function SignInForm({
  t,
  next,
  devHint,
  signIn,
  signUpHref,
}: {
  t: Translate<SignInTextKey>;
  next: string;
  devHint: boolean;
  signIn: SignInAction;
  /** Buyer website only (its `t` then also knows the sign-up keys): where "Sign up" goes. */
  signUpHref?: string;
}) {
  const [mode, setMode] = useState<"phone" | "email">("phone");
  const tSignUp = t as Translate<SignUpTextKey>;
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
      {/* Sign-in never reaches the sign-up steps, so their text keys are never asked for. */}
      <Flow key={mode} t={tSignUp} next={next} devHint={devHint} signIn={signIn} start={{ step: mode === "phone" ? "password" : "email" }} />
      {signUpHref && (
        <p className="text-center text-sm text-stone-600">
          {tSignUp("login.noAccount")}{" "}
          <a href={signUpHref} className="font-medium text-stone-900 hover:underline">
            {tSignUp("login.signUp")}
          </a>
        </p>
      )}
    </div>
  );
}

/** Buyer sign-up: phone, one SMS code (while the admins' sign-up code is on), then a password (and an optional name). */
export function SignUpForm({
  t,
  next,
  devHint,
  signIn,
  loginHref,
}: {
  t: Translate<SignUpTextKey>;
  next: string;
  devHint: boolean;
  signIn: SignInAction;
  loginHref: string;
}) {
  return (
    <div className="space-y-5">
      <Flow t={t} next={next} devHint={devHint} signIn={signIn} start={{ step: "signup" }} />
      <p className="text-center text-sm text-stone-600">
        <a href={loginHref} className="font-medium text-stone-900 hover:underline">
          {t("signup.haveAccount")}
        </a>
      </p>
    </div>
  );
}

type FlowProps = { t: Translate<SignUpTextKey>; next: string; devHint: boolean; signIn: SignInAction; start: SignInState };

/** Restarts (from `start`, keeping what was typed) when the person goes back or asks for a reset. */
function Flow(props: Omit<FlowProps, "start"> & { start: SignInState }) {
  const [restart, setRestart] = useState({ n: 0, state: props.start });
  return (
    <Steps
      key={restart.n}
      {...props}
      start={restart.state}
      goTo={(state) => setRestart({ n: restart.n + 1, state })}
    />
  );
}

function PasswordInput({ name = "password", label, hint, value, onChange, autoComplete }: {
  name?: string;
  label: string;
  hint?: string;
  value?: string;
  onChange?: (value: string) => void;
  autoComplete: "current-password" | "new-password";
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        name={name}
        type="password"
        required
        autoComplete={autoComplete}
        {...(onChange && { value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value) })}
        className={inputClass}
      />
    </Field>
  );
}

/** A new password, checked as it is typed against the shared rule. */
function NewPassword({ t, label, onProblem }: { t: Translate<SignUpTextKey>; label: string; onProblem: (blocked: boolean) => void }) {
  const [password, setPassword] = useState("");
  const problem = password ? passwordProblem(password) : null;
  return (
    <>
      <PasswordInput
        label={label}
        hint={t("login.passwordHint")}
        autoComplete="new-password"
        value={password}
        onChange={(value) => {
          setPassword(value);
          onProblem(!value || Boolean(passwordProblem(value)));
        }}
      />
      {problem && <Alert>{t(problem === "short" ? "password.short" : "password.special")}</Alert>}
    </>
  );
}

function Steps({ t, next, devHint, signIn, start, goTo }: FlowProps & { goTo: (state: SignInState) => void }) {
  const [state, action] = useActionState(signIn, start);
  const [blocked, setBlocked] = useState(true);
  const devCodeHint = devHint ? t("login.devHint") : undefined;
  const hidden = (fields: Record<string, string | undefined>) =>
    Object.entries({ next, ...fields }).map(([name, value]) => value !== undefined && <input key={name} type="hidden" name={name} value={value} />);
  const linkButton = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="w-full text-sm text-stone-600 hover:underline">
      {label}
    </button>
  );
  const phoneField = (
    <Field label={t("login.phone")}>
      <input name="phone" type="tel" required autoComplete="tel" defaultValue={state.phone ?? "+992 "} className={inputClass} />
    </Field>
  );
  const emailField = (
    <Field label={t("login.email")}>
      <input name="email" type="email" required autoComplete="email" defaultValue={state.email ?? ""} className={inputClass} />
    </Field>
  );
  const error = state.error && <Alert>{state.error}</Alert>;
  const back = (to: SignInState) => linkButton(t("login.back"), () => goTo(to));

  switch (state.step) {
    case "password":
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent: "password" })}
          {phoneField}
          <PasswordInput label={t("login.password")} autoComplete="current-password" />
          {error}
          <SubmitButton className="w-full">{t("login.verify")}</SubmitButton>
          {linkButton(t("login.forgot"), () => goTo({ step: "forgot", phone: state.phone }))}
        </form>
      );
    case "needsSetup":
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent: "setupRequest", phone: state.phone })}
          <p className="text-sm text-stone-600">{t("login.needsPassword")}</p>
          {error}
          <SubmitButton className="w-full">{t("login.sendSetupCode")}</SubmitButton>
          {back({ step: "password", phone: state.phone })}
        </form>
      );
    case "setupCode":
    case "signupCode":
    case "resetCode":
    case "emailCode": {
      const intent = { setupCode: "setupVerify", signupCode: "signupConfirm", resetCode: "resetConfirm", emailCode: "emailVerify" }[state.step];
      const sent =
        state.step === "emailCode"
          ? t("login.emailCodeSent", { email: state.email ?? "" })
          : state.step === "resetCode"
            ? t(state.channel === "email" ? "login.resetSentEmail" : "login.resetSentSms", { to: state.sentTo ?? "" })
            : t("login.codeSent", { phone: state.phone ?? "" });
      const withPassword = state.step === "signupCode" || state.step === "resetCode";
      // The admins turned the sign-up code off: phone and password only.
      const withoutCode = state.step === "signupCode" && state.signupWithoutCode;
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent, phone: state.phone, email: state.email, sentTo: state.sentTo, signupWithoutCode: withoutCode ? "1" : undefined })}
          {!withoutCode && (
            <>
              <p className="text-sm text-stone-600">{sent}</p>
              <CodeField label={t(state.step === "emailCode" || state.channel === "email" ? "login.emailCode" : "login.code")} hint={devCodeHint} />
            </>
          )}
          {state.step === "signupCode" && (
            <Field label={t("signup.name")}>
              <input name="name" autoComplete="name" className={inputClass} />
            </Field>
          )}
          {withPassword && <NewPassword t={t} label={t("login.newPassword")} onProblem={setBlocked} />}
          {error}
          <SubmitButton className="w-full" disabled={withPassword && blocked}>
            {t(state.step === "signupCode" ? "signup.create" : state.step === "resetCode" ? "login.resetSave" : "login.verify")}
          </SubmitButton>
          {state.step === "emailCode"
            ? linkButton(t("login.changeEmail"), () => goTo({ step: "email", email: state.email }))
            : state.step === "signupCode"
              ? back({ step: "signup", phone: state.phone })
              : back(state.email ? { step: "email", email: state.email } : { step: "password", phone: state.phone })}
        </form>
      );
    }
    case "loginCode": {
      const codeStep = { phone: state.phone, challengeToken: state.challengeToken, sentTo: state.sentTo };
      return (
        <div className="space-y-4">
          <form action={action} className="space-y-4">
            {hidden({ intent: "loginVerify", ...codeStep })}
            <p className="text-sm text-stone-600">{t("login.codeSentTo", { to: state.sentTo ?? "" })}</p>
            <CodeField label={t("login.code")} hint={devCodeHint} />
            {error}
            <SubmitButton className="w-full">{t("login.verify")}</SubmitButton>
          </form>
          {/* Its own form: the code field above is required, and asking again needs no code. */}
          <form action={action}>
            {hidden({ intent: "loginResend", ...codeStep })}
            <SubmitButton variant="ghost" className="w-full">
              {t("login.resend")}
            </SubmitButton>
          </form>
          {back({ step: "password", phone: state.phone })}
        </div>
      );
    }
    case "setupPassword":
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent: "setupPassword", phone: state.phone, setupToken: state.setupToken })}
          <NewPassword t={t} label={t("login.newPassword")} onProblem={setBlocked} />
          {error}
          <SubmitButton className="w-full" disabled={blocked}>
            {t("login.setPassword")}
          </SubmitButton>
        </form>
      );
    case "forgot":
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent: "resetRequest" })}
          <p className="text-sm text-stone-600">{t("login.resetIntro")}</p>
          {state.email !== undefined ? emailField : phoneField}
          {error}
          <SubmitButton className="w-full">{t("login.sendCode")}</SubmitButton>
          {back(state.email !== undefined ? { step: "email", email: state.email } : { step: "password", phone: state.phone })}
        </form>
      );
    case "email":
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent: "emailRequest" })}
          <p className="text-sm text-stone-600">{t("login.emailHint")}</p>
          {emailField}
          <PasswordInput label={t("login.password")} autoComplete="current-password" />
          {error}
          <SubmitButton className="w-full">{t("login.sendCode")}</SubmitButton>
          {linkButton(t("login.forgot"), () => goTo({ step: "forgot", email: state.email ?? "" }))}
        </form>
      );
    case "signup":
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent: "signupRequest" })}
          {phoneField}
          {error}
          {/* Whether a code is sent is the admins' switch, so the button doesn't promise one. */}
          <SubmitButton className="w-full">{t("signup.continue")}</SubmitButton>
        </form>
      );
  }
}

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
  | "emailSignIn.save"
  | "emailSignIn.saved"
  | "login.devHint";

/**
 * Adding (or changing) email sign-in on an account: the email, then a code emailed to it. Email
 * sign-in uses the account's password (the same as for the phone).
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
      {confirmState.error && <Alert>{confirmState.error}</Alert>}
      <div className="flex gap-2">
        <SubmitButton>{t("emailSignIn.save")}</SubmitButton>
        {cancel}
      </div>
    </form>
  );
}

/** Text the password settings need from the app's dictionary. */
export type PasswordSettingsTextKey =
  | "passwordSettings.title"
  | "passwordSettings.intro"
  | "passwordSettings.current"
  | "passwordSettings.new"
  | "passwordSettings.save"
  | "passwordSettings.saved"
  | "login.passwordHint"
  | "password.short"
  | "password.special";

/** Changing the account's password (used with the phone and the email). Other devices are signed out. */
export function PasswordSettings({ t, changePassword }: { t: Translate<PasswordSettingsTextKey>; changePassword: SignInAction }) {
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(false);
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("passwordSettings.title")}</h2>
      <p className="text-sm text-stone-600">{t("passwordSettings.intro")}</p>
      {saved && <Alert tone="success">{t("passwordSettings.saved")}</Alert>}
      <ChangePasswordForm
        key={attempt}
        t={t}
        changePassword={changePassword}
        onSaved={() => {
          setSaved(true);
          setAttempt(attempt + 1);
        }}
        onEdit={() => setSaved(false)}
      />
    </section>
  );
}

function ChangePasswordForm({ t, changePassword, onSaved, onEdit }: {
  t: Translate<PasswordSettingsTextKey>;
  changePassword: SignInAction;
  onSaved: () => void;
  onEdit: () => void;
}) {
  const [state, action] = useActionState(async (prev: SignInState, form: FormData) => {
    const result = await changePassword(prev, form);
    if (result.ok) onSaved();
    return result;
  }, { step: "password" });
  const [password, setPassword] = useState("");
  const problem = password ? passwordProblem(password) : null;
  return (
    <form action={action} onChange={onEdit} className="space-y-3">
      <PasswordInput name="currentPassword" label={t("passwordSettings.current")} autoComplete="current-password" />
      <Field label={t("passwordSettings.new")} hint={t("login.passwordHint")}>
        <input
          name="newPassword"
          type="password"
          required
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
      </Field>
      {problem && <Alert>{t(problem === "short" ? "password.short" : "password.special")}</Alert>}
      {state.error && <Alert>{state.error}</Alert>}
      <SubmitButton disabled={Boolean(problem) || !password}>{t("passwordSettings.save")}</SubmitButton>
    </form>
  );
}
