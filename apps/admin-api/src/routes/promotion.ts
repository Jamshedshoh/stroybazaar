import { prisma, type Prisma } from "@stroybazaar/db";
import {
  campaignInclude,
  campaignPayload,
  conflict,
  dayOf,
  dealKey,
  hasFeature,
  notFound,
  STATUSES_FOR_STATE,
  tajikToday,
  type CampaignWithProducts,
  loadFeatureFlags,
  loadPromotionSettings,
  savePromotionSettings,
  saveFeatureFlags,
  unprocessable,
  z,
  type ApiRouter,
  type FeatureFlagValue,
  type PromotionSettingsValues,
} from "@stroybazaar/server";
import * as S from "../schemas";

/** The switches with their chosen suppliers by name, and the limits with the admin who last changed them. */
async function describePromotion(flags: FeatureFlagValue[], settings: PromotionSettingsValues) {
  const supplierIds = [...new Set(flags.flatMap((flag) => flag.supplierIds))];
  const [suppliers, updatedBy] = await Promise.all([
    prisma.supplier.findMany({ where: { id: { in: supplierIds } }, select: { id: true, name: true, status: true }, orderBy: { name: "asc" } }),
    settings.updatedById
      ? prisma.user.findUnique({ where: { id: settings.updatedById }, select: { id: true, name: true, phone: true } })
      : null,
  ]);
  return {
    flags: flags.map((flag) => ({
      key: flag.key,
      mode: flag.mode,
      suppliers: suppliers.filter((s) => flag.supplierIds.includes(s.id)),
      updatedAt: flag.updatedAt?.toISOString() ?? null,
    })),
    maxDiscountPercent: settings.maxDiscountPercent,
    campaignsNeedApproval: settings.campaignsNeedApproval,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
    updatedBy,
  };
}

const adminCampaignInclude = { ...campaignInclude, supplier: { select: { id: true, name: true, status: true } } } as const;
type AdminCampaignRow = CampaignWithProducts & { supplier: { id: string; name: string; status: "pending" | "verified" | "suspended" } };

async function describeCampaigns(rows: AdminCampaignRow[]) {
  const flags = await loadFeatureFlags();
  const today = tajikToday();
  return rows.map((c) => ({
    ...campaignPayload(c, today, hasFeature(flags, c.supplier, dealKey(c.kind))),
    supplier: { id: c.supplier.id, name: c.supplier.name },
  }));
}

async function describeCampaign(row: AdminCampaignRow) {
  const [one] = await describeCampaigns([row]);
  return one!;
}

async function findCampaign(campaignId: string) {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, include: adminCampaignInclude });
  if (!campaign) throw notFound("Campaign");
  return campaign;
}

/** Decides a pending campaign, unless someone changed it meanwhile (409 WRONG_STATE). */
async function decide(campaign: AdminCampaignRow, data: Prisma.CampaignUpdateManyMutationInput) {
  if (campaign.status !== "pending") throw conflict("WRONG_STATE", "Only a pending campaign can be approved or rejected.", { status: campaign.status });
  const { count } = await prisma.campaign.updateMany({ where: { id: campaign.id, status: "pending" }, data });
  if (!count) throw conflict("WRONG_STATE", "The campaign changed meanwhile; reload it.");
  return describeCampaign(await findCampaign(campaign.id));
}

export function registerPromotionRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/campaigns",
    tags: ["Campaigns"],
    summary: "Supplier campaigns, newest first",
    access: ["admin"],
    query: S.CampaignQuery,
    response: { status: 200, description: "OK.", schema: z.array(S.AdminCampaign) },
    handler: async ({ query }) => {
      const rows = await prisma.campaign.findMany({
        where: {
          ...(query.supplierId ? { supplierId: query.supplierId } : {}),
          ...(query.status ? { status: { in: STATUSES_FOR_STATE[query.status] } } : {}),
        },
        include: adminCampaignInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      const all = await describeCampaigns(rows);
      return query.status ? all.filter((c) => c.state === query.status) : all;
    },
  });

  api.route({
    method: "post",
    path: "/campaigns/{campaignId}/approve",
    tags: ["Campaigns"],
    summary: "Approve a pending campaign",
    description: "Its prices apply from its first day while the supplier has the feature. Refused once its last day has passed (409 `TOO_LATE`).",
    access: ["admin"],
    params: S.CampaignParams,
    response: { status: 200, description: "Approved.", schema: S.AdminCampaign },
    errors: [404, 409],
    handler: async ({ user, params }) => {
      const campaign = await findCampaign(params.campaignId);
      if (campaign.status === "pending" && dayOf(campaign.endsOn) < tajikToday()) {
        throw conflict("TOO_LATE", "This campaign's days have passed; reject it instead.");
      }
      const saved = await decide(campaign, { status: "approved", reviewedById: user.id, reviewedAt: new Date() });
      console.info(`[admin] campaign ${campaign.id} approved by=${user.id}`);
      return saved;
    },
  });

  api.route({
    method: "post",
    path: "/campaigns/{campaignId}/reject",
    tags: ["Campaigns"],
    summary: "Reject a pending campaign with a note to the supplier",
    access: ["admin"],
    params: S.CampaignParams,
    body: S.RejectCampaignRequest,
    response: { status: 200, description: "Rejected.", schema: S.AdminCampaign },
    errors: [404, 409],
    handler: async ({ user, params, body }) => {
      const campaign = await findCampaign(params.campaignId);
      const saved = await decide(campaign, { status: "rejected", reviewNote: body.note, reviewedById: user.id, reviewedAt: new Date() });
      console.info(`[admin] campaign ${campaign.id} rejected by=${user.id}`);
      return saved;
    },
  });

  api.route({
    method: "get",
    path: "/settings/promotion",
    tags: ["Settings"],
    summary: "Supplier capability switches and campaign limits",
    description: "Each capability is off, on for chosen suppliers, or on for every verified supplier. A suspended supplier never has one.",
    access: ["admin"],
    response: { status: 200, description: "OK.", schema: S.PromotionSettings },
    handler: async () => describePromotion(await loadFeatureFlags(), await loadPromotionSettings()),
  });

  api.route({
    method: "put",
    path: "/settings/promotion",
    tags: ["Settings"],
    summary: "Change the capability switches and campaign limits",
    description:
      "Takes effect at once: turning a deal kind or `campaigns` off pauses those campaigns (their prices stop applying); turning it back on resumes them. Records the admin who changed them.",
    access: ["admin"],
    body: S.UpdatePromotionSettings,
    response: { status: 200, description: "Saved.", schema: S.PromotionSettings },
    errors: [422],
    handler: async ({ user, body }) => {
      const ids = [...new Set(body.flags.flatMap((flag) => flag.supplierIds))];
      const found = await prisma.supplier.findMany({ where: { id: { in: ids } }, select: { id: true } });
      const unknown = ids.filter((id) => !found.some((s) => s.id === id));
      if (unknown.length) throw unprocessable("UNKNOWN_SUPPLIER", "Some chosen suppliers don't exist.", { supplierIds: unknown });

      const flags = await saveFeatureFlags(body.flags, user.id);
      const settings = await savePromotionSettings(
        { maxDiscountPercent: body.maxDiscountPercent, campaignsNeedApproval: body.campaignsNeedApproval },
        user.id,
      );
      const summary = body.flags.map((flag) => `${flag.key}=${flag.mode}${flag.mode === "chosen" ? `(${flag.supplierIds.length})` : ""}`).join(" ");
      console.info(
        `[admin] promotion settings ${summary} maxDiscountPercent=${body.maxDiscountPercent} campaignsNeedApproval=${body.campaignsNeedApproval} by=${user.id}`,
      );
      return describePromotion(flags, settings);
    },
  });
}
