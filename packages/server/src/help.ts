// The Help page an app shows: one audience's visible FAQs and its Telegram links. The buyer API serves the buyers'
// to anyone; supplier-api serves the suppliers' to supplier staff, so the suppliers' group link never reaches buyers.
import { prisma } from "@stroybazaar/db";
import type { HelpAudience, LocalizedText } from "@stroybazaar/shared";
import { z } from "./zod";

const Text = z.object({ en: z.string(), ru: z.string(), tj: z.string() });
const Link = z.string().nullable();

export const HelpPage = z
  .object({
    sections: z.array(
      z.object({
        id: z.string(),
        title: Text,
        entries: z.array(
          z.object({
            id: z.string(),
            question: Text,
            answer: Text.openapi({ description: "Plain text; a blank line separates paragraphs." }),
          }),
        ),
      }),
    ),
    links: z
      .object({
        news: Link.openapi({ description: "The news channel." }),
        group: Link.openapi({ description: "This audience's Telegram group." }),
        support: Link.openapi({ description: "The support account, for private matters." }),
      })
      .openapi({ description: "Telegram links (https://t.me/…); null when an admin hasn't set one." }),
  })
  .openapi("HelpPage");

/** The visible sections of `audience`, in order, each with its visible entries; a section with none is left out. */
export async function loadHelpPage(audience: HelpAudience): Promise<z.input<typeof HelpPage>> {
  const [sections, settings] = await Promise.all([
    prisma.faqSection.findMany({
      where: { audience, visible: true },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      include: { entries: { where: { visible: true }, orderBy: [{ position: "asc" }, { id: "asc" }] } },
    }),
    prisma.helpSettings.findUnique({ where: { id: 1 } }),
  ]);
  return {
    sections: sections
      .filter((section) => section.entries.length > 0)
      .map((section) => ({
        id: section.id,
        title: section.title as LocalizedText,
        entries: section.entries.map((entry) => ({
          id: entry.id,
          question: entry.question as LocalizedText,
          answer: entry.answer as LocalizedText,
        })),
      })),
    links: {
      news: settings?.newsUrl ?? null,
      group: (audience === "buyer" ? settings?.buyerGroupUrl : settings?.supplierGroupUrl) ?? null,
      support: settings?.supportUrl ?? null,
    },
  };
}
