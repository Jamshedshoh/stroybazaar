import { prisma, type HelpAudience } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase } from "./helpers";

const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });
const LINKS = {
  newsUrl: "https://t.me/sb_news",
  buyerGroupUrl: "https://t.me/+buyers",
  supplierGroupUrl: "https://t.me/+suppliers-only",
  supportUrl: "https://t.me/sb_support",
};

/** A section with entries given as [question, position, visible?]. */
function section(audience: HelpAudience, title: string, position: number, entries: [string, number, boolean?][], visible = true) {
  return prisma.faqSection.create({
    data: {
      audience,
      title: t(title),
      position,
      visible,
      entries: {
        create: entries.map(([question, at, shown = true]) => ({
          question: t(question),
          answer: t(`${question} answer`),
          position: at,
          visible: shown,
        })),
      },
    },
  });
}

beforeEach(resetDatabase);

describe("GET /help", () => {
  it("shows visible buyer FAQs in order, with the buyers' links", async () => {
    await section("buyer", "Paying", 2, [["How do I pay?", 1]]);
    await section("buyer", "Ordering", 1, [["Second", 2], ["Hidden", 1, false], ["First", 0]]);
    await section("buyer", "Hidden section", 0, [["Secret", 1]], false);
    await section("buyer", "Only hidden entries", 3, [["Nope", 1, false]]);
    await section("supplier", "Products", 0, [["How do I add a product?", 1]]);
    await prisma.helpSettings.create({ data: LINKS });

    // No sign-in needed.
    const res = await http().get("/v1/help").expect(200);
    expect(res.body.sections.map((s: { title: { en: string } }) => s.title.en)).toEqual(["Ordering", "Paying"]);
    expect(res.body.sections[0].entries.map((e: { question: { en: string } }) => e.question.en)).toEqual(["First", "Second"]);
    expect(res.body.sections[0].entries[0]).toEqual({ id: expect.any(String), question: t("First"), answer: t("First answer") });
    expect(res.body.links).toEqual({ news: LINKS.newsUrl, group: LINKS.buyerGroupUrl, support: LINKS.supportUrl });
    // The suppliers' group stays with suppliers.
    expect(JSON.stringify(res.body)).not.toContain(LINKS.supplierGroupUrl);
  });

  it("has nothing to show before anything is set up", async () => {
    const res = await http().get("/v1/help").expect(200);
    expect(res.body).toEqual({ sections: [], links: { news: null, group: null, support: null } });
  });
});
