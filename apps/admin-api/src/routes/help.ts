// Admins write the Help pages: FAQ sections and entries for each audience, and the Telegram links. The apps read
// them through GET /help on the buyer API and supplier-api, which leave out hidden ones.
import { prisma, type HelpAudience, type Prisma } from "@stroybazaar/db";
import { notFound, type ApiRouter } from "@stroybazaar/server";
import type { LocalizedText } from "@stroybazaar/shared";
import * as S from "../schemas";

const ORDER = [{ position: "asc" }, { id: "asc" }] satisfies Prisma.FaqSectionOrderByWithRelationInput[];
const sectionInclude = { entries: { orderBy: ORDER } } satisfies Prisma.FaqSectionInclude;
type SectionRow = Prisma.FaqSectionGetPayload<{ include: typeof sectionInclude }>;
type EntryRow = SectionRow["entries"][number];

const entryPayload = (entry: EntryRow) => ({
  id: entry.id,
  question: entry.question as LocalizedText,
  answer: entry.answer as LocalizedText,
  position: entry.position,
  visible: entry.visible,
});

const sectionPayload = (section: SectionRow) => ({
  id: section.id,
  audience: section.audience,
  title: section.title as LocalizedText,
  position: section.position,
  visible: section.visible,
  entries: section.entries.map(entryPayload),
});

async function sectionsOf(audience: HelpAudience) {
  const sections = await prisma.faqSection.findMany({ where: { audience }, orderBy: ORDER, include: sectionInclude });
  return { sections: sections.map(sectionPayload) };
}

async function findSection(id: string) {
  const section = await prisma.faqSection.findUnique({ where: { id }, include: sectionInclude });
  if (!section) throw notFound("Section");
  return section;
}

async function findEntry(id: string) {
  const entry = await prisma.faqEntry.findUnique({ where: { id }, include: { section: { select: { audience: true } } } });
  if (!entry) throw notFound("Question");
  return entry;
}

/**
 * The positions after moving `id` one place up or down among `siblings` (in order): the list is numbered 0, 1, 2…
 * afresh, so gaps and ties from earlier deletions or concurrent adds don't matter. At either end nothing moves.
 */
function reorder(siblings: { id: string; position: number }[], id: string, direction: "up" | "down") {
  const ids = siblings.map((s) => s.id);
  const from = ids.indexOf(id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from >= 0 && to >= 0 && to < ids.length) [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  const before = new Map(siblings.map((s) => [s.id, s.position]));
  return ids.map((sid, position) => ({ id: sid, position })).filter((s) => before.get(s.id) !== s.position);
}

const nextPosition = (max: number | null | undefined) => (max ?? -1) + 1;

async function describeLinks() {
  const settings = await prisma.helpSettings.findUnique({ where: { id: 1 } });
  const updatedBy = settings?.updatedById
    ? await prisma.user.findUnique({ where: { id: settings.updatedById }, select: { id: true, name: true, phone: true } })
    : null;
  return {
    newsUrl: settings?.newsUrl ?? null,
    buyerGroupUrl: settings?.buyerGroupUrl ?? null,
    supplierGroupUrl: settings?.supplierGroupUrl ?? null,
    supportUrl: settings?.supportUrl ?? null,
    updatedAt: settings?.updatedAt.toISOString() ?? null,
    updatedBy,
  };
}

export function registerHelpRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/help/sections",
    tags: ["Help"],
    summary: "One audience's FAQ sections",
    description: "In order, each with its entries; hidden sections and entries included.",
    access: ["admin"],
    query: S.HelpAudienceQuery,
    response: { status: 200, description: "OK.", schema: S.AdminFaqSections },
    handler: ({ query }) => sectionsOf(query.audience),
  });

  api.route({
    method: "post",
    path: "/help/sections",
    tags: ["Help"],
    summary: "Add a section",
    description: "Placed last, visible.",
    access: ["admin"],
    body: S.CreateFaqSection,
    response: { status: 201, description: "Created.", schema: S.AdminFaqSection },
    handler: async ({ user, body }) => {
      const last = await prisma.faqSection.aggregate({ where: { audience: body.audience }, _max: { position: true } });
      const section = await prisma.faqSection.create({
        data: { audience: body.audience, title: body.title, position: nextPosition(last._max.position), updatedById: user.id },
        include: sectionInclude,
      });
      return sectionPayload(section);
    },
  });

  api.route({
    method: "patch",
    path: "/help/sections/{sectionId}",
    tags: ["Help"],
    summary: "Rename, hide or show a section",
    access: ["admin"],
    params: S.FaqSectionParams,
    body: S.UpdateFaqSection,
    response: { status: 200, description: "Saved.", schema: S.AdminFaqSection },
    errors: [404],
    handler: async ({ user, params, body }) => {
      await findSection(params.sectionId);
      const section = await prisma.faqSection.update({
        where: { id: params.sectionId },
        data: { title: body.title, visible: body.visible, updatedById: user.id },
        include: sectionInclude,
      });
      return sectionPayload(section);
    },
  });

  api.route({
    method: "delete",
    path: "/help/sections/{sectionId}",
    tags: ["Help"],
    summary: "Delete a section and its questions",
    access: ["admin"],
    params: S.FaqSectionParams,
    response: { status: 204, description: "Deleted." },
    errors: [404],
    handler: async ({ params }) => {
      await findSection(params.sectionId);
      await prisma.faqSection.delete({ where: { id: params.sectionId } });
    },
  });

  api.route({
    method: "post",
    path: "/help/sections/{sectionId}/move",
    tags: ["Help"],
    summary: "Move a section up or down",
    access: ["admin"],
    params: S.FaqSectionParams,
    body: S.MoveRequest,
    response: { status: 200, description: "The audience's sections, in their new order.", schema: S.AdminFaqSections },
    errors: [404],
    handler: async ({ params, body }) => {
      const { audience } = await findSection(params.sectionId);
      await prisma.$transaction(async (tx) => {
        const siblings = await tx.faqSection.findMany({ where: { audience }, orderBy: ORDER, select: { id: true, position: true } });
        for (const change of reorder(siblings, params.sectionId, body.direction)) {
          await tx.faqSection.update({ where: { id: change.id }, data: { position: change.position } });
        }
      });
      return sectionsOf(audience);
    },
  });

  api.route({
    method: "post",
    path: "/help/sections/{sectionId}/entries",
    tags: ["Help"],
    summary: "Add a question to a section",
    description: "Placed last, visible.",
    access: ["admin"],
    params: S.FaqSectionParams,
    body: S.CreateFaqEntry,
    response: { status: 201, description: "Created.", schema: S.AdminFaqEntry },
    errors: [404],
    handler: async ({ user, params, body }) => {
      await findSection(params.sectionId);
      const last = await prisma.faqEntry.aggregate({ where: { sectionId: params.sectionId }, _max: { position: true } });
      const entry = await prisma.faqEntry.create({
        data: {
          sectionId: params.sectionId,
          question: body.question,
          answer: body.answer,
          position: nextPosition(last._max.position),
          updatedById: user.id,
        },
      });
      return entryPayload(entry);
    },
  });

  api.route({
    method: "patch",
    path: "/help/entries/{entryId}",
    tags: ["Help"],
    summary: "Edit, hide or show a question",
    access: ["admin"],
    params: S.FaqEntryParams,
    body: S.UpdateFaqEntry,
    response: { status: 200, description: "Saved.", schema: S.AdminFaqEntry },
    errors: [404],
    handler: async ({ user, params, body }) => {
      await findEntry(params.entryId);
      const entry = await prisma.faqEntry.update({
        where: { id: params.entryId },
        data: { question: body.question, answer: body.answer, visible: body.visible, updatedById: user.id },
      });
      return entryPayload(entry);
    },
  });

  api.route({
    method: "delete",
    path: "/help/entries/{entryId}",
    tags: ["Help"],
    summary: "Delete a question",
    access: ["admin"],
    params: S.FaqEntryParams,
    response: { status: 204, description: "Deleted." },
    errors: [404],
    handler: async ({ params }) => {
      await findEntry(params.entryId);
      await prisma.faqEntry.delete({ where: { id: params.entryId } });
    },
  });

  api.route({
    method: "post",
    path: "/help/entries/{entryId}/move",
    tags: ["Help"],
    summary: "Move a question up or down within its section",
    access: ["admin"],
    params: S.FaqEntryParams,
    body: S.MoveRequest,
    response: { status: 200, description: "The audience's sections, in their new order.", schema: S.AdminFaqSections },
    errors: [404],
    handler: async ({ params, body }) => {
      const entry = await findEntry(params.entryId);
      await prisma.$transaction(async (tx) => {
        const siblings = await tx.faqEntry.findMany({
          where: { sectionId: entry.sectionId },
          orderBy: ORDER,
          select: { id: true, position: true },
        });
        for (const change of reorder(siblings, params.entryId, body.direction)) {
          await tx.faqEntry.update({ where: { id: change.id }, data: { position: change.position } });
        }
      });
      return sectionsOf(entry.section.audience);
    },
  });

  api.route({
    method: "get",
    path: "/settings/help",
    tags: ["Help"],
    summary: "The Telegram links on the Help pages",
    access: ["admin"],
    response: { status: 200, description: "OK.", schema: S.HelpLinks },
    handler: () => describeLinks(),
  });

  api.route({
    method: "put",
    path: "/settings/help",
    tags: ["Help"],
    summary: "Change the Telegram links",
    description: "Each an https://t.me/… link, or empty or null for none. Shows in the apps at once.",
    access: ["admin"],
    body: S.UpdateHelpLinks,
    response: { status: 200, description: "Saved.", schema: S.HelpLinks },
    handler: async ({ user, body }) => {
      const data = {
        newsUrl: body.newsUrl || null,
        buyerGroupUrl: body.buyerGroupUrl || null,
        supplierGroupUrl: body.supplierGroupUrl || null,
        supportUrl: body.supportUrl || null,
        updatedById: user.id,
      };
      await prisma.helpSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
      console.info(`[admin] help links changed by=${user.id}`);
      return describeLinks();
    },
  });
}
