import { readFileSync } from "node:fs";
import { prisma, type HelpAudience } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase } from "./helpers";

type Text = { en: string; ru: string; tj: string };
const MIGRATION = new URL("../../../packages/db/prisma/migrations/20261227160000_help_drafts/migration.sql", import.meta.url);

// The test schema is migrated once and emptied before each test, so the drafts are inserted again here, one
// statement at a time (each follows a line that reads exactly `-- statement`).
beforeEach(async () => {
  await resetDatabase();
  const statements = readFileSync(MIGRATION, "utf8").split(/^-- statement\r?$/m).slice(1);
  for (const statement of statements) await prisma.$executeRawUnsafe(statement);
});

describe("the first drafts of the FAQs", () => {
  it("the drafts cover both audiences in all three languages", async () => {
    const sections = await prisma.faqSection.findMany({ include: { entries: true } });
    const of = (audience: HelpAudience) => sections.filter((s) => s.audience === audience);
    expect(of("buyer").length).toBeGreaterThanOrEqual(6);
    expect(of("supplier").length).toBeGreaterThanOrEqual(5);
    for (const audience of ["buyer", "supplier"] as const) {
      const entries = of(audience).flatMap((s) => s.entries).length;
      expect(entries, audience).toBeGreaterThanOrEqual(15);
      expect(entries, audience).toBeLessThanOrEqual(20);
    }
    for (const section of sections) {
      expect(section.visible).toBe(true);
      expect(section.entries.length, (section.title as Text).en).toBeGreaterThan(0);
      for (const text of [section.title, ...section.entries.flatMap((e) => [e.question, e.answer])] as Text[]) {
        for (const lang of ["en", "ru", "tj"] as const) expect(text[lang]?.trim(), JSON.stringify(text)).toBeTruthy();
      }
      for (const entry of section.entries) expect(entry.visible).toBe(true);
    }
    // The owner sets the Telegram links.
    expect(await prisma.helpSettings.count()).toBe(0);
  });

  it("promises nothing undecided, and says once, to suppliers, that there is no commission", async () => {
    const entries = await prisma.faqEntry.findMany({ include: { section: true } });
    const answers = entries.map((e) => ({ audience: e.section.audience, en: (e.answer as Text).en.toLowerCase() }));
    expect(answers.filter((a) => /subscription|cancel/.test(a.en))).toEqual([]);
    const commission = answers.filter((a) => a.en.includes("commission"));
    expect(commission).toHaveLength(1);
    expect(commission[0]!.audience).toBe("supplier");
  });

  it("are what the buyers' Help page shows", async () => {
    const res = await http().get("/v1/help").expect(200);
    expect(res.body.sections.length).toBeGreaterThanOrEqual(6);
    expect(res.body.links).toEqual({ news: null, group: null, support: null });
  });
});
