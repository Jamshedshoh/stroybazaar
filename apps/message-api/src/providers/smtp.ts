// Email by SMTP (any mail server or service that takes SMTP: the host's own, Hostinger mail, Mailgun...).
import nodemailer, { type Transporter } from "nodemailer";
import { ProviderError, type EmailProvider } from "./types";

export type SmtpSettings = {
  host: string;
  port: number;
  /** TLS from the start (port 465); otherwise STARTTLS when the server offers it (587). */
  secure: boolean;
  user?: string;
  password?: string;
  /** The From header, e.g. `StroyBazaar <no-reply@stroybazaar.tj>`. */
  from: string;
};

const TIMEOUT_MS = 12_000;

// Refusals no second try changes: a wrong login, an address or message the server won't take.
const FATAL_CODES = new Set(["EAUTH", "EENVELOPE", "EMESSAGE"]);

type SmtpFailure = Error & { code?: string; responseCode?: number };

/** A nodemailer failure as a ProviderError: a 5xx answer or a refusal is fatal, a 4xx answer or a lost connection retriable. */
function toProviderError(error: SmtpFailure): ProviderError {
  const code = error.code ?? (error.responseCode ? `SMTP_${error.responseCode}` : "SMTP_ERROR");
  const status = error.responseCode;
  const retriable = status !== undefined ? status < 500 : !FATAL_CODES.has(code);
  return new ProviderError(code, error.message, retriable);
}

/**
 * `sendMail`, given up on after `ms` as a retriable TIMEOUT: nodemailer's own timeouts limit each step of the
 * conversation, not the whole send. The abandoned send may still finish; its late failure is dropped.
 */
async function within<T>(send: Promise<T>, ms: number): Promise<T> {
  send.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ProviderError("TIMEOUT", `The mail server didn't finish within ${ms / 1000} s.`, true)), ms);
  });
  try {
    return await Promise.race([send, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function createSmtp(settings: SmtpSettings, transport?: Transporter, timeoutMs = TIMEOUT_MS): EmailProvider {
  const mailer =
    transport ??
    nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: settings.user ? { user: settings.user, pass: settings.password ?? "" } : undefined,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });

  return {
    name: "smtp",
    async send(m) {
      try {
        const info = await within(mailer.sendMail({ from: settings.from, to: m.to, subject: m.subject, text: m.text }), timeoutMs);
        return { providerMessageId: info.messageId ?? null, parts: 1 };
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        throw toProviderError(error as SmtpFailure);
      }
    },
  };
}
