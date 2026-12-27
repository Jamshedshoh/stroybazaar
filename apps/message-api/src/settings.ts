// Prices for the message log's costs (one MessageSettings row; none means the defaults).
import { prisma } from "@stroybazaar/db";

export type MessageSettingsValues = {
  /** TJS per SMS part through OsonSMS (and the console). */
  smsPartPrice: number;
  /** TJS per SMS part through the backups. */
  twilioSmsPartPrice: number;
  telnyxSmsPartPrice: number;
  /** TJS per email. */
  emailPrice: number;
  updatedAt: Date | null;
  updatedById: string | null;
};

// OsonSMS starts at 0.05 somoni per SMS (osonsms.com); admins set the real prices, the backups' included.
const DEFAULTS = { smsPartPrice: 0.05, twilioSmsPartPrice: 0, telnyxSmsPartPrice: 0, emailPrice: 0 };

export type MessagePrices = typeof DEFAULTS;

const values = (
  row: { smsPartPrice: unknown; twilioSmsPartPrice: unknown; telnyxSmsPartPrice: unknown; emailPrice: unknown; updatedAt: Date; updatedById: string | null },
): MessageSettingsValues => ({
  smsPartPrice: Number(row.smsPartPrice),
  twilioSmsPartPrice: Number(row.twilioSmsPartPrice),
  telnyxSmsPartPrice: Number(row.telnyxSmsPartPrice),
  emailPrice: Number(row.emailPrice),
  updatedAt: row.updatedAt,
  updatedById: row.updatedById,
});

export async function loadMessageSettings(): Promise<MessageSettingsValues> {
  const row = await prisma.messageSettings.findUnique({ where: { id: 1 } });
  return row ? values(row) : { ...DEFAULTS, updatedAt: null, updatedById: null };
}

/** Saves the prices and the admin who changed them. Messages already sent keep the cost they had. */
export async function saveMessageSettings(settings: MessagePrices, adminId: string): Promise<MessageSettingsValues> {
  const data = { ...settings, updatedById: adminId };
  return values(await prisma.messageSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } }));
}

/** TJS per SMS part through `provider`: each SMS costs the price of the provider that sent it. */
export function smsPartPriceFor(provider: string, prices: MessagePrices): number {
  if (provider === "twilio") return prices.twilioSmsPartPrice;
  if (provider === "telnyx") return prices.telnyxSmsPartPrice;
  return prices.smsPartPrice;
}
