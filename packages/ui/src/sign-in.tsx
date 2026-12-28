"use client";

import {
  passwordProblem,
  phoneAutoComplete,
  phoneCountries,
  phoneRest,
  splitPhone,
  type CountryId,
  type PhoneCountry,
} from "@stroybazaar/shared";
import type { SignInState } from "@stroybazaar/api-client";
import { useActionState, useState } from "react";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

export type { SignInState } from "@stroybazaar/api-client";

/** A server action for one step; it redirects once signed in. */
export type SignInAction = (prev: SignInState, form: FormData) => Promise<SignInState>;

type Translate<K extends string> = (key: K, vars?: Record<string, string | number>) => string;

/** Text the sign-in and sign-up forms need from the app's dictionary. */
export type SignInTextKey =
  | "login.phone"
  | "login.country"
  | "login.sendCode"
  | "login.code"
  | "login.verify"
  | "login.codeSent"
  | "login.devHint"
  | "login.password"
  | "login.forgot"
  | "login.needsPassword"
  | "login.sendSetupCode"
  | "login.newPassword"
  | "login.passwordHint"
  | "login.setPassword"
  | "login.resetIntro"
  | "login.resetSentSms"
  | "login.resetSave"
  | "login.back"
  | "login.codeSentTo"
  | "login.codeSentTelegram"
  | "login.codeTelegram"
  | "login.chooseTitle"
  | "login.chooseTelegram"
  | "login.chooseSms"
  | "login.telegramUnreachable"
  | "login.codeResent"
  | "login.codeLimit"
  | "login.resend"
  | "login.sendSmsInstead"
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
 * Sign-in for the websites, by phone only: phone + password (no SMS); an account without a password
 * gets one SMS code to set one, and "Forgot password?" texts a code. Every step posts to the app's
 * one `signIn` server action with an `intent`.
 */
export function SignInForm({
  t,
  next,
  devHint,
  signIn,
  signUpHref,
  countries,
}: {
  t: Translate<SignInTextKey>;
  next: string;
  devHint: boolean;
  signIn: SignInAction;
  /** Buyer website only (its `t` then also knows the sign-up keys): where "Sign up" goes. */
  signUpHref?: string;
  /** The countries whose numbers can sign in (`phoneCountries`); Tajikistan alone when left out. */
  countries?: readonly PhoneCountry[];
}) {
  const tSignUp = t as Translate<SignUpTextKey>;
  return (
    <div className="space-y-5">
      {/* Sign-in never reaches the sign-up steps, so their text keys are never asked for. */}
      <Flow t={tSignUp} next={next} devHint={devHint} signIn={signIn} countries={countries} start={{ step: "password" }} />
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
  countries,
}: {
  t: Translate<SignUpTextKey>;
  next: string;
  devHint: boolean;
  signIn: SignInAction;
  loginHref: string;
  countries?: readonly PhoneCountry[];
}) {
  return (
    <div className="space-y-5">
      <Flow t={t} next={next} devHint={devHint} signIn={signIn} countries={countries} start={{ step: "signup" }} />
      <p className="text-center text-sm text-stone-600">
        <a href={loginHref} className="font-medium text-stone-900 hover:underline">
          {t("signup.haveAccount")}
        </a>
      </p>
    </div>
  );
}

type FlowProps = {
  t: Translate<SignUpTextKey>;
  next: string;
  devHint: boolean;
  signIn: SignInAction;
  countries?: readonly PhoneCountry[];
  start: SignInState;
};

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

function Steps({ t, next, devHint, signIn, countries, start, goTo }: FlowProps & { goTo: (state: SignInState) => void }) {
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
      <PhoneInput phone={state.phone} countries={countries} label={t("login.phone")} countryLabel={t("login.country")} />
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
    case "resetCode": {
      const intent = { setupCode: "setupVerify", signupCode: "signupConfirm", resetCode: "resetConfirm" }[state.step];
      const sent =
        state.step === "resetCode"
          ? t("login.resetSentSms", { to: state.sentTo ?? "" })
          : t("login.codeSent", { phone: state.phone ?? "" });
      const withPassword = state.step === "signupCode" || state.step === "resetCode";
      // The admins turned the sign-up code off: phone and password only.
      const withoutCode = state.step === "signupCode" && state.signupWithoutCode;
      return (
        <form action={action} className="space-y-4">
          {hidden({ intent, phone: state.phone, sentTo: state.sentTo, signupWithoutCode: withoutCode ? "1" : undefined })}
          {!withoutCode && (
            <>
              <p className="text-sm text-stone-600">{sent}</p>
              <CodeField label={t("login.code")} hint={devCodeHint} />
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
          {state.step === "signupCode" ? back({ step: "signup", phone: state.phone }) : back({ step: "password", phone: state.phone })}
        </form>
      );
    }
    case "loginChoose": {
      // Telegram connected: nothing was sent yet. Each choice is its own form, posting the step's fields.
      const choice = { phone: state.phone, challengeToken: state.challengeToken, sentTo: state.sentTo };
      return (
        <div className="space-y-4">
          <p className="text-sm text-stone-600">{t("login.chooseTitle")}</p>
          <form action={action}>
            {hidden({ intent: "chooseTelegram", ...choice })}
            <SubmitButton className="w-full">{t("login.chooseTelegram")}</SubmitButton>
          </form>
          <form action={action}>
            {hidden({ intent: "chooseSms", ...choice })}
            <SubmitButton variant="secondary" className="w-full">
              {t("login.chooseSms", { to: state.sentTo ?? "" })}
            </SubmitButton>
          </form>
          {error}
          {back({ step: "password", phone: state.phone })}
        </div>
      );
    }
    case "loginCode": {
      // A connected Telegram gets the code from the bot; "Send by SMS instead" is the way out when Telegram is out of reach.
      const telegram = state.codeChannel === "telegram";
      const codeStep = {
        phone: state.phone,
        challengeToken: state.challengeToken,
        sentTo: state.sentTo,
        codeChannel: state.codeChannel,
        telegramFailed: state.telegramFailed ? "1" : undefined,
      };
      const sentText = telegram
        ? t("login.codeSentTelegram")
        : state.telegramFailed
          ? t("login.telegramUnreachable", { to: state.sentTo ?? "" })
          : t("login.codeSentTo", { to: state.sentTo ?? "" });
      return (
        <div className="space-y-4">
          <form action={action} className="space-y-4">
            {hidden({ intent: "loginVerify", ...codeStep })}
            <p className="text-sm text-stone-600">{sentText}</p>
            {/* Only right after asking again: not carried in the step's fields, so it goes once the page moves on. */}
            {state.notice === "codeResent" && <Alert tone="success">{t("login.codeResent")}</Alert>}
            {state.notice === "codeLimit" && <Alert tone="warning">{t("login.codeLimit")}</Alert>}
            {/* The development hint points at the log, where only SMS codes are written. */}
            <CodeField label={telegram ? t("login.codeTelegram") : t("login.code")} hint={telegram ? undefined : devCodeHint} />
            {error}
            <SubmitButton className="w-full">{t("login.verify")}</SubmitButton>
          </form>
          {/* Their own forms: the code field above is required, and asking again needs no code. */}
          <form action={action}>
            {hidden({ intent: "loginResend", ...codeStep })}
            <SubmitButton variant="ghost" className="w-full">
              {t("login.resend")}
            </SubmitButton>
          </form>
          {telegram && (
            <form action={action}>
              {hidden({ intent: "loginSms", ...codeStep })}
              <SubmitButton variant="ghost" className="w-full">
                {t("login.sendSmsInstead")}
              </SubmitButton>
            </form>
          )}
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
          {phoneField}
          {error}
          <SubmitButton className="w-full">{t("login.sendCode")}</SubmitButton>
          {back({ step: "password", phone: state.phone })}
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

/** Changing the account's password. Other devices are signed out. */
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

const TAJIKISTAN_ONLY = phoneCountries([], "en");

/**
 * The phone field: the country's code in gray on the left, the rest of the number typed after it (`phone`, a whole
 * number, shows without its code). With more than one country allowed, the gray code is a picker of `countries`.
 * A number pasted or autofilled in full picks its country (when allowed) and loses its code as it comes in. Posts
 * `phone` (what was typed) and `phoneCountry`.
 */
export function PhoneInput({ phone, countries = TAJIKISTAN_ONLY, label, countryLabel }: {
  phone?: string;
  countries?: readonly PhoneCountry[];
  /**
   * The number box's accessible name ("Phone number"). A surrounding <label> names only its first control, which is
   * the picker once there is one, so the box carries its own.
   */
  label: string;
  /** The picker's accessible name ("Country"). */
  countryLabel: string;
}) {
  const ids = countries.map((c) => c.id);
  const start = splitPhone(phone ?? "", ids);
  const [country, setCountry] = useState<CountryId>(start?.country ?? countries[0]!.id);
  const chosen = countries.find((c) => c.id === country) ?? countries[0]!;
  return (
    <span className="flex w-full overflow-hidden rounded-lg border border-stone-300 bg-white text-sm transition focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
      {countries.length > 1 ? (
        <select
          name="phoneCountry"
          aria-label={countryLabel}
          value={chosen.id}
          onChange={(event) => setCountry(event.currentTarget.value as CountryId)}
          className="max-w-[45%] border-r border-stone-300 bg-stone-50 px-2 text-stone-600 outline-none"
        >
          {countries.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} {c.name}
            </option>
          ))}
        </select>
      ) : (
        <>
          <span className="flex items-center border-r border-stone-300 bg-stone-50 px-3 text-stone-500 select-none">{chosen.code}</span>
          <input type="hidden" name="phoneCountry" value={chosen.id} />
        </>
      )}
      <input
        name="phone"
        type="tel"
        aria-label={label}
        required
        autoComplete={phoneAutoComplete(countries.length)}
        placeholder={chosen.placeholder}
        defaultValue={start ? start.rest : phoneRest(phone ?? "", chosen.id)}
        onChange={(event) => {
          const value = event.currentTarget.value;
          const split = splitPhone(value, ids);
          if (split) {
            setCountry(split.country);
            event.currentTarget.value = split.rest;
            return;
          }
          const rest = phoneRest(value, chosen.id);
          if (rest !== value) event.currentTarget.value = rest;
        }}
        className="min-w-0 flex-1 bg-white px-3 py-2 outline-none"
      />
    </span>
  );
}
