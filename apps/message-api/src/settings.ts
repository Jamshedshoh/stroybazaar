// Prices for the message log's costs (one MessageSettings row; none means the defaults).
import { prisma } from "@stroybazaar/db";

export type MessageSettingsValues = {
  /** TJS per SMS part. */
  smsPartPrice: number;
  /** TJS per email. */
  emailPrice: number;
  updatedAt: Date | null;
  updatedById: string | null;
};

// OsonSMS starts at 0.05 somoni per SMS (osonsms.com); admins set the real price.
const DEFAULTS = { smsPartPrice: 0.05, emailPrice: 0 };

const values = (row: { smsPartPrice: unknown; emailPrice: unknown; updatedAt: Date; updatedById: string | null }): MessageSettingsValues => ({
  smsPartPrice: Number(row.smsPartPrice),
  emailPrice: Number(row.emailPrice),
  updatedAt: row.updatedAt,
  updatedById: row.updatedById,
});

export async function loadMessageSettings(): Promise<MessageSettingsValues> {
  const row = await prisma.messageSettings.findUnique({ where: { id: 1 } });
  return row ? values(row) : { ...DEFAULTS, updatedAt: null, updatedById: null };
}

/** Saves the prices and the admin who changed them. Messages already sent keep the cost they had. */
export async function saveMessageSettings(settings: { smsPartPrice: number; emailPrice: number }, adminId: string): Promise<MessageSettingsValues> {
  const data = { ...settings, updatedById: adminId };
  return values(await prisma.messageSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } }));
}
