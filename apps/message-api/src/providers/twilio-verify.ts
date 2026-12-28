// Twilio Verify (https://www.twilio.com/docs/verify/api), for codes only: Twilio makes the code, sends it in its own
// wording and checks it. Used instead of a plain SMS when TWILIO_VERIFY_SERVICE_SID is set and an SMS is marked
// `oneTimeCode`; trial accounts may use it (to their verified numbers), unlike custom SMS text (error 572006).
//
// Twilio keeps one pending code per number for 10 minutes and sends the same code again when asked within them.
// A start that times out or loses its connection counts as not sent: asking again sends that same code, so
// nothing is lost. A start is retried (by send.ts) only when Twilio says it didn't take it (429 / 20429).
import twilio from "twilio";
import { credentialsOf, type TwilioLogin } from "./twilio";
import { ProviderError, type CodeVerifier } from "./types";

const TIMEOUT_MS = 12_000;
const TOO_MANY_REQUESTS = 20429;
// Twilio's "max check attempts reached": that code can no longer be approved, so it is a wrong code, not an outage.
const MAX_CHECK_ATTEMPTS = 60202;

/** The two Verify calls message-api makes; the default is the twilio package, tests pass a fake. */
export type VerifyClient = {
  createVerification(to: string): Promise<{ sid: string }>;
  createCheck(to: string, code: string): Promise<{ status: string }>;
};

export type TwilioVerifySettings = TwilioLogin & {
  /** The Verify service (VA…): its friendly name is the name in Twilio's message, its code length must stay 6. */
  serviceSid: string;
};

/** The twilio package's client for `login`, under its account. autoRetry stays off: send.ts decides what is retried. */
export function twilioClient(login: TwilioLogin) {
  const { username, password } = credentialsOf(login);
  return twilio(username, password, { accountSid: login.accountSid, timeout: TIMEOUT_MS, autoRetry: false });
}

function packageClient(settings: TwilioVerifySettings): VerifyClient {
  const service = twilioClient(settings).verify.v2.services(settings.serviceSid);
  return {
    createVerification: (to) => service.verifications.create({ to, channel: "sms" }),
    createCheck: (to, code) => service.verificationChecks.create({ to, code }),
  };
}

/** Twilio's answer as the package's RestException gives it; `status` is missing when Twilio never answered. */
const answerOf = (error: unknown) => {
  const e = error as { status?: unknown; code?: unknown; message?: unknown };
  return {
    status: typeof e?.status === "number" ? e.status : undefined,
    code: typeof e?.code === "number" || typeof e?.code === "string" ? Number(e.code) : undefined,
    message: typeof e?.message === "string" ? e.message : String(error),
  };
};

/** A failed call as a ProviderError: Twilio's own code when it answered, VERIFY_UNREACHABLE when it didn't. */
function failure(error: unknown, retriable: (status: number, code: number | undefined) => boolean): ProviderError {
  const { status, code, message } = answerOf(error);
  if (status === undefined) return new ProviderError("VERIFY_UNREACHABLE", message, false);
  return new ProviderError(String(code ?? `HTTP_${status}`), message, retriable(status, code));
}

export function createTwilioVerify(settings: TwilioVerifySettings, injected?: VerifyClient): CodeVerifier {
  let client = injected;
  /**
   * Built on first use: the twilio package refuses some settings outright (an account SID that doesn't start with
   * AC), and that must fail the code it was for, with the reason in the log, not stop message-api's every channel.
   */
  const clientNow = (): VerifyClient => {
    if (client) return client;
    try {
      client = packageClient(settings);
      return client;
    } catch (error) {
      throw new ProviderError("NOT_CONFIGURED", error instanceof Error ? error.message : String(error), false);
    }
  };

  return {
    async start(phone) {
      const verify = clientNow();
      try {
        const verification = await verify.createVerification(phone);
        return { providerMessageId: verification.sid, parts: 1 };
      } catch (error) {
        throw failure(error, (status, code) => status === 429 && (code === undefined || code === TOO_MANY_REQUESTS));
      }
    },

    async check(phone, code) {
      const verify = clientNow();
      try {
        return (await verify.createCheck(phone, code)).status === "approved";
      } catch (error) {
        const answer = answerOf(error);
        // Gone (expired, already approved, out of attempts) or out of attempts: not approved.
        if (answer.status === 404 || answer.code === MAX_CHECK_ATTEMPTS) return false;
        throw failure(error, () => false);
      }
    },
  };
}
