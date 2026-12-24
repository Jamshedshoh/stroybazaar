import { createAuthClient, unwrap, ApiRequestError, type Auth } from "./index";

/** Where a sign-in (or sign-up, a reset, or adding an email) has got to, for the forms. */
export type SignInStep =
  | "password"
  | "needsSetup"
  | "setupCode"
  | "setupPassword"
  | "forgot"
  | "resetCode"
  | "email"
  | "emailCode"
  | "signup"
  | "signupCode";

export interface SignInState {
  step: SignInStep;
  phone?: string;
  email?: string;
  /** From the setup code, for setting the first password. */
  setupToken?: string;
  /** Where a reset code went, masked (`a***@example.com`). */
  sentTo?: string;
  channel?: "sms" | "email";
  error?: string;
  /** Adding an email or changing the password: saved. */
  ok?: boolean;
}

export interface SignInContext {
  authUrl: string;
  app: "buyer" | "supplier" | "admin";
  /** Buyers sign up; supplier and admin accounts are linked by an admin. */
  allowSignUp: boolean;
  /** The message to show for a refusal (each app translates its own). */
  describe: (error: unknown) => Promise<string>;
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
  const phone = form.has("phone") ? normalizePhone(field("phone")) : undefined;
  const email = form.has("email") ? field("email").trim().toLowerCase() : undefined;
  const who = { ...(phone && { phone }), ...(email && { email }) };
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
      if (r.ok) return { session: r.value };
      if (r.error instanceof ApiRequestError && r.error.code === "PASSWORD_NOT_SET") return { state: { step: "needsSetup", phone } };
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
      const r = await attempt({ step: "forgot", ...who }, () =>
        unwrap(auth.POST("/auth/password/reset/request", { body: { ...who, app } })),
      );
      return { state: r.ok ? { step: "resetCode", ...who, sentTo: r.value.to, channel: r.value.channel } : r.state };
    }
    case "resetConfirm": {
      const sentTo = field("sentTo") || undefined;
      const r = await attempt({ step: "resetCode", ...who, sentTo }, () =>
        unwrap(auth.POST("/auth/password/reset/confirm", { body: { ...who, code, password, app } })),
      );
      return r.ok ? { session: r.value } : { state: r.state };
    }
    case "emailRequest": {
      const r = await attempt({ step: "email", email }, () =>
        unwrap(auth.POST("/auth/email/request", { body: { email: email!, password } })),
      );
      return { state: r.ok ? { step: "emailCode", email } : r.state };
    }
    case "emailVerify": {
      const r = await attempt({ step: "emailCode", email }, () => unwrap(auth.POST("/auth/email/verify", { body: { email: email!, code, app } })));
      return r.ok ? { session: r.value } : { state: r.state };
    }
    case "signupRequest":
    case "signupConfirm": {
      if (!ctx.allowSignUp) throw new Error("Sign-up is only for buyers.");
      if (intent === "signupRequest") {
        const r = await attempt({ step: "signup", phone }, () => unwrap(auth.POST("/auth/signup/request", { body: { phone: phone! } })));
        return { state: r.ok ? { step: "signupCode", phone } : r.state };
      }
      const name = field("name").trim() || undefined;
      const r = await attempt({ step: "signupCode", phone }, () =>
        unwrap(auth.POST("/auth/signup/confirm", { body: { phone: phone!, code, password, ...(name && { name }) } })),
      );
      return r.ok ? { session: r.value } : { state: r.state };
    }
    default:
      throw new Error(`Unknown sign-in step: ${intent}`);
  }
}
