import nodemailer, { type SendMailOptions, type Transporter } from "nodemailer";
import { describe, expect, it } from "vitest";
import { readProviders } from "../src/config";
import { createSmtp } from "../src/providers/smtp";

const S = { host: "smtp.example.tj", port: 465, secure: true, from: "StroyBazaar <no-reply@example.tj>" };
const mail = { id: "m1", to: "a@example.com", subject: "StroyBazaar code: 123456", text: "Your StroyBazaar code is 123456." };

/** A transport whose sendMail fails with an SMTP error like nodemailer's. */
const failing = (responseCode: number | undefined, code: string) =>
  ({
    sendMail: async () => {
      throw Object.assign(new Error(`${responseCode ?? ""} refused`), { responseCode, code });
    },
  }) as unknown as Transporter;

describe("SMTP", () => {
  it("sends from EMAIL_FROM to the address with the subject and text", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const sent: unknown[] = [];
    const original = transport.sendMail.bind(transport);
    transport.sendMail = (async (options: SendMailOptions) => {
      sent.push(options);
      return original(options);
    }) as typeof transport.sendMail;

    const smtp = createSmtp(S, transport);
    expect(smtp.name).toBe("smtp");
    const result = await smtp.send(mail);
    expect(result.parts).toBe(1);
    expect(result.providerMessageId).toBeTruthy();
    expect(sent[0]).toMatchObject({ from: S.from, to: "a@example.com", subject: mail.subject, text: mail.text });
  });

  it("doesn't retry a refused address or a bad login, and retries a busy server", async () => {
    await expect(createSmtp(S, failing(550, "EENVELOPE")).send(mail)).rejects.toMatchObject({ code: "EENVELOPE", retriable: false });
    await expect(createSmtp(S, failing(535, "EAUTH")).send(mail)).rejects.toMatchObject({ code: "EAUTH", retriable: false });
    await expect(createSmtp(S, failing(421, "EENVELOPE")).send(mail)).rejects.toMatchObject({ retriable: true });
    await expect(createSmtp(S, failing(undefined, "ETIMEDOUT")).send(mail)).rejects.toMatchObject({ code: "ETIMEDOUT", retriable: true });
  });

  it("gives up on a mail server that doesn't finish in time, and its late answer breaks nothing", async () => {
    const hung = { sendMail: () => new Promise(() => undefined) } as unknown as Transporter;
    await expect(createSmtp(S, hung, 30).send(mail)).rejects.toMatchObject({ code: "TIMEOUT", retriable: true });

    const late = {
      sendMail: () => new Promise((_, reject) => setTimeout(() => reject(new Error("421 too late")), 60)),
    } as unknown as Transporter;
    await expect(createSmtp(S, late, 20).send(mail)).rejects.toMatchObject({ code: "TIMEOUT" });
    // The abandoned send fails after the deadline: an unhandled rejection here would fail the run.
    await new Promise((resolve) => setTimeout(resolve, 100));
  });

  it("is chosen by EMAIL_PROVIDER=smtp, and names the missing settings without their values", () => {
    expect(readProviders({ EMAIL_PROVIDER: "smtp", SMTP_HOST: "h", SMTP_PORT: "587", EMAIL_FROM: "a@b.tj" }).email.name).toBe("smtp");
    expect(() => readProviders({ EMAIL_PROVIDER: "smtp", SMTP_HOST: "h", SMTP_PASSWORD: "secret-pw" })).toThrow(
      "EMAIL_PROVIDER=smtp needs SMTP_HOST, SMTP_PORT, EMAIL_FROM",
    );
    expect(() => readProviders({ EMAIL_PROVIDER: "smtp", SMTP_HOST: "h", SMTP_PORT: "port", EMAIL_FROM: "a@b.tj" })).toThrow("SMTP_PORT");
  });
});
