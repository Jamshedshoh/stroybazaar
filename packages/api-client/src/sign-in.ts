import { countryById, HOME_COUNTRY, isCountryId, phoneFromField, type CountryId, type Locale } from "@stroybazaar/shared";
import { createAuthClient, unwrap, ApiRequestError, type Auth } from "./index";

/** Where a sign-in (or sign-up, or a reset) has got to, for the forms. */
export type SignInStep =
  | "password"
  | "needsSetup"
  | "setupCode"
  | "setupPassword"
  | "forgot"
  | "resetCode"
  | "signup"
  | "signupCode"
  | "loginChoose"
  | "loginCode";

export interface SignInState {
  step: SignInStep;
  phone?: string;
  /** From the setup code, for setting the first password. */
  setupToken?: string;
  /** Where a reset or sign-in code went, masked (`+992*****0101`). */
  sentTo?: string;
  /** From a password answer that needs a code too, for choosing where it goes and `/auth/password/login/verify`. */
  challengeToken?: string;
  /** Which way the sign-in code went: to the account's connected Telegram, or by SMS (`sentTo`). */
  codeChannel?: "sms" | "telegram";
  /** The person wanted the code in Telegram, but Telegram couldn't be reached and it was texted instead. */
  telegramFailed?: boolean;
  /** Right after asking for a code again: a new one went out, or the 3 per 10 minutes were used up and none did. */
  notice?: "codeResent" | "codeLimit";
  /** The sign-up code is off: the sign-up form asks for no code. */
  signupWithoutCode?: boolean;
  error?: string;
  /** Changing the password: saved. */
  ok?: boolean;
}

export interface SignInContext {
  authUrl: string;
  app: "buyer" | "supplier" | "admin" | "driver";
  /** Buyers and drivers sign up; supplier and admin accounts are linked by an admin. */
  allowSignUp: boolean;
  /** The message to show for a refusal (each app translates its own). */
  describe: (error: unknown) => Promise<string>;
}

/**
 * The countries whose numbers can sign in, for the phone fields (admins choose them). Tajikistan alone when
 * auth-api doesn't answer: the field then looks as it always did, and auth-api judges the number anyway.
 */
export async function signInCountries(authUrl: string): Promise<CountryId[]> {
  try {
    const { countries } = await unwrap(createAuthClient(authUrl).GET("/auth/countries"));
    return countries.filter(isCountryId);
  } catch {
    return [HOME_COUNTRY];
  }
}

/** The texts a phone refusal needs from the app's dictionary. */
export type PhoneRefusalTextKey = "login.countryNotAllowed" | "login.countryUnknown" | "login.phoneIncomplete";

/**
 * A phone number refused for its country (403 `COUNTRY_NOT_ALLOWED`) or its length (422 `PHONE_INCOMPLETE`), from
 * auth-api or admin-api, in the page's language with the country's name; null for any other error.
 */
export function phoneRefusalMessage(
  error: unknown,
  t: (key: PhoneRefusalTextKey, vars?: Record<string, string | number>) => string,
  locale: Locale,
): string | null {
  if (!(error instanceof ApiRequestError)) return null;
  if (error.code !== "COUNTRY_NOT_ALLOWED" && error.code !== "PHONE_INCOMPLETE") return null;
  const id = String(error.details?.country ?? "");
  if (!isCountryId(id)) return error.code === "COUNTRY_NOT_ALLOWED" ? t("login.countryUnknown") : error.message;
  const country = countryById(id);
  if (error.code === "COUNTRY_NOT_ALLOWED") return t("login.countryNotAllowed", { country: country.names[locale] });
  return t("login.phoneIncomplete", { country: country.names[locale], digits: country.length, code: country.code });
}

/** Accepts "+992 92 555 01 01", "92-555-0101" or "992925550101" and returns E.164. */
export function normalizePhone(input: string) {
  const digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.length === 9) return `+992${digits}`;
  return `+${digits}`;
}

/**
 * Runs one step of the websites' sign-in forms, chosen by the form's `intent`. Returns the next
 * state for the form, or the session once signed in (the app then stores it and redirects).
 */
export async function signInStep(
  form: FormData,
  ctx: SignInContext,
): Promise<{ state: SignInState } | { session: Auth["AuthToken"] }> {
  const field = (name: string) => String(form.get(name) ?? "");
  const intent = field("intent");
  const auth = createAuthClient(ctx.authUrl);
  const app = ctx.app;
  // The phone field shows the country's code (picked, or +992) and takes the rest; the steps after it carry the
  // whole number.
  const phone = form.has("phone") ? phoneFromField(field("phone"), field("phoneCountry")) : undefined;
  const code = field("code").trim();
  const password = field("password");

  // The state to return when `run` is refused: same step, with the message.
  const attempt = async <T>(onError: SignInState, run: () => Promise<T>) => {
    try {
      return { ok: true as const, value: await run() };
    } catch (error) {
      return { ok: false as const, state: { ...onError, error: await ctx.describe(error) }, error };
    }
  };

  switch (intent) {
    case "password": {
      const r = await attempt({ step: "password", phone }, () =>
        unwrap(auth.POST("/auth/password/login", { body: { phone: phone!, password, app } })),
      );
      if (r.ok) {
        if ("codeRequired" in r.value) {
          const { challengeToken, to, channel } = r.value;
          // Telegram connected: nothing was sent yet, the person chooses Telegram or SMS first.
          if (channel === null) return { state: { step: "loginChoose", phone, challengeToken, sentTo: to } };
          return { state: { step: "loginCode", phone, challengeToken, sentTo: to, codeChannel: channel } };
        }
        return { session: r.value };
      }
      if (r.error instanceof ApiRequestError && r.error.code === "PASSWORD_NOT_SET") return { state: { step: "needsSetup", phone } };
      return { state: r.state };
    }
    case "chooseTelegram":
    case "chooseSms": {
      // The first code of a Telegram-connected sign-in, sent the way the person chose.
      const challengeToken = field("challengeToken");
      const onChoose: SignInState = { step: "loginChoose", phone, challengeToken, sentTo: field("sentTo") || undefined };
      const channel = intent === "chooseTelegram" ? ("telegram" as const) : ("sms" as const);
      const r = await attempt(onChoose, () => unwrap(auth.POST("/auth/password/login/resend", { body: { challengeToken, channel } })));
      if (r.ok) {
        const codeChannel = r.value.channel;
        const telegramFailed = channel === "telegram" && codeChannel === "sms" ? true : undefined;
        // The first code needs no "new code sent"; only say when the limit stopped it.
        const notice = r.value.sent ? undefined : ("codeLimit" as const);
        return { state: { step: "loginCode", phone, challengeToken, sentTo: r.value.to, codeChannel, telegramFailed, notice } };
      }
      // The 10 minutes ran out, or a reset or logout came meanwhile: enter the password again.
      if (r.error instanceof ApiRequestError && r.error.code === "CHALLENGE_INVALID") {
        return { state: { step: "password", phone, error: r.state.error } };
      }
      return { state: r.state };
    }
    case "loginVerify":
    case "loginResend":
    case "loginSms": {
      const challengeToken = field("challengeToken");
      const channel = field("codeChannel");
      const onCode: SignInState = {
        step: "loginCode",
        phone,
        challengeToken,
        sentTo: field("sentTo") || undefined,
        codeChannel: channel === "telegram" || channel === "sms" ? channel : undefined,
        telegramFailed: field("telegramFailed") === "1" ? true : undefined,
      };
      if (intent !== "loginVerify") {
        // "Send by SMS instead" asks for an SMS, and so does a resend once the step is SMS (it goes the same way);
        // otherwise the server picks (Telegram, or SMS if it refuses).
        const body = intent === "loginSms" || channel === "sms" ? { challengeToken, channel: "sms" as const } : { challengeToken };
        const r = await attempt(onCode, () => unwrap(auth.POST("/auth/password/login/resend", { body })));
        if (!r.ok) return { state: r.state };
        // Telegram was asked (a resend on a Telegram step) and the code was texted: say so, and keep saying it while
        // the step stays SMS. "Send by SMS instead" is the person's own choice, not Telegram failing.
        const asked = intent === "loginSms" ? undefined : onCode.telegramFailed || (channel === "telegram" && r.value.channel === "sms");
        return {
          state: {
            ...onCode,
            sentTo: r.value.to,
            codeChannel: r.value.channel,
            telegramFailed: asked && r.value.channel === "sms" ? true : undefined,
            notice: r.value.sent ? "codeResent" : "codeLimit",
          },
        };
      }
      const r = await attempt(onCode, () => unwrap(auth.POST("/auth/password/login/verify", { body: { challengeToken, code } })));
      if (r.ok) return { session: r.value };
      // The 10 minutes ran out, or a reset or logout came meanwhile: enter the password again.
      if (r.error instanceof ApiRequestError && r.error.code === "CHALLENGE_INVALID") {
        return { state: { step: "password", phone, error: r.state.error } };
      }
      return { state: r.state };
    }
    case "setupRequest": {
      const r = await attempt({ step: "needsSetup", phone }, () => unwrap(auth.POST("/auth/otp/request", { body: { phone: phone!, app } })));
      return { state: r.ok ? { step: "setupCode", phone } : r.state };
    }
    case "setupVerify": {
      const r = await attempt({ step: "setupCode", phone }, () => unwrap(auth.POST("/auth/otp/verify", { body: { phone: phone!, code, app } })));
      return { state: r.ok ? { step: "setupPassword", phone, setupToken: r.value.setupToken } : r.state };
    }
    case "setupPassword": {
      const setupToken = field("setupToken");
      const r = await attempt({ step: "setupPassword", phone, setupToken }, () =>
        unwrap(auth.POST("/auth/password/setup", { body: { setupToken, password } })),
      );
      if (r.ok) return { session: r.value };
      // The 10 minutes ran out: start the code again.
      if (r.error instanceof ApiRequestError && r.error.code === "SETUP_INVALID") return { state: { ...r.state, step: "needsSetup" } };
      return { state: r.state };
    }
    case "resetRequest": {
      const r = await attempt({ step: "forgot", phone }, () =>
        unwrap(auth.POST("/auth/password/reset/request", { body: { phone: phone!, app } })),
      );
      return { state: r.ok ? { step: "resetCode", phone, sentTo: r.value.to } : r.state };
    }
    case "resetConfirm": {
      const sentTo = field("sentTo") || undefined;
      const r = await attempt({ step: "resetCode", phone, sentTo }, () =>
        unwrap(auth.POST("/auth/password/reset/confirm", { body: { phone: phone!, code, password, app } })),
      );
      return r.ok ? { session: r.value } : { state: r.state };
    }
    case "signupRequest":
    case "signupConfirm": {
      if (!ctx.allowSignUp) throw new Error("Sign-up is only for buyers and drivers.");
      if (intent === "signupRequest") {
        const r = await attempt({ step: "signup", phone }, () => unwrap(auth.POST("/auth/signup/request", { body: { phone: phone! } })));
        if (!r.ok) return { state: r.state };
        return { state: { step: "signupCode", phone, ...(!r.value.codeSent && { signupWithoutCode: true }) } };
      }
      const name = field("name").trim() || undefined;
      const withoutCode = field("signupWithoutCode") === "1";
      const r = await attempt({ step: "signupCode", phone, ...(withoutCode && { signupWithoutCode: true }) }, () =>
        unwrap(
          auth.POST("/auth/signup/confirm", {
            body: { phone: phone!, password, ...(!withoutCode && { code }), ...(name && { name }), ...(app === "driver" && { app }) },
          }),
        ),
      );
      if (r.ok) return { session: r.value };
      // The sign-up code was turned on meanwhile: start again from the phone, which sends one.
      if (r.error instanceof ApiRequestError && r.error.code === "CODE_REQUIRED") {
        return { state: { step: "signup", phone, error: r.state.error } };
      }
      return { state: r.state };
    }
    default:
      throw new Error(`Unknown sign-in step: ${intent}`);
  }
}
