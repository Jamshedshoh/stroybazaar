import { prisma } from "@stroybazaar/db";
import { CATEGORY_PLACEMENTS, conflict, notFound, spotPayload, unprocessable, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";

type LocalizedText = { en: string; ru: string; tj: string };

/** Category names for spots, by category id. */
async function categoryNames(ids: (string | null)[]): Promise<Map<string, LocalizedText>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return new Map();
  const nodes = await prisma.catalogNode.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true } });
  return new Map(nodes.map((n) => [n.id, n.name as LocalizedText]));
}

export async function describeSpots<T extends Parameters<typeof spotPayload>[0]>(spots: T[]) {
  const names = await categoryNames(spots.map((s) => s.categoryId));
  return spots.map((s) => spotPayload(s, s.categoryId ? (names.get(s.categoryId) ?? null) : null));
}

export function registerSpotRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/spots",
    tags: ["Spots"],
    summary: "Every sponsored spot",
    access: ["admin"],
    response: { status: 200, description: "OK, home spots first, then by category.", schema: S.Spot.array() },
    handler: async () => {
      const spots = await prisma.spot.findMany({ orderBy: [{ placement: "asc" }, { categoryId: "asc" }, { createdAt: "asc" }] });
      return describeSpots(spots);
    },
  });

  api.route({
    method: "post",
    path: "/spots",
    tags: ["Spots"],
    summary: "Set up a sponsored spot",
    description: "One spot per home placement, and one per category placement and category.",
    access: ["admin"],
    body: S.CreateSpotRequest,
    response: { status: 201, description: "Created.", schema: S.Spot },
    errors: [409, 422],
    handler: async ({ user, body }) => {
      const forCategory = CATEGORY_PLACEMENTS.includes(body.placement);
      if (forCategory) {
        const category = body.categoryId ? await prisma.catalogNode.findUnique({ where: { id: body.categoryId }, select: { level: true } }) : null;
        if (category?.level !== "category") throw unprocessable("BAD_CATEGORY", "Pick a category for this placement.");
      } else if (body.categoryId) {
        throw unprocessable("BAD_CATEGORY", "Home placements don't belong to a category.");
      }
      const categoryId = forCategory ? body.categoryId! : null;
      const existing = await prisma.spot.findFirst({ where: { placement: body.placement, categoryId } });
      if (existing) throw conflict("SPOT_EXISTS", "This spot is already set up: edit it instead.", { spotId: existing.id });
      const spot = await prisma.spot.create({
        data: {
          placement: body.placement,
          categoryId,
          places: body.places,
          priceDay: body.priceDay,
          priceWeek: body.priceWeek,
          priceMonth: body.priceMonth,
          active: body.active ?? true,
        },
      });
      console.info(`[admin] spot ${spot.id} ${spot.placement}${categoryId ? `:${categoryId}` : ""} created by=${user.id}`);
      return (await describeSpots([spot]))[0]!;
    },
  });

  api.route({
    method: "patch",
    path: "/spots/{spotId}",
    tags: ["Spots"],
    summary: "Change a spot's places, prices or on/off",
    access: ["admin"],
    params: S.SpotParams,
    body: S.UpdateSpotRequest,
    response: { status: 200, description: "Saved.", schema: S.Spot },
    errors: [404, 422],
    handler: async ({ user, params, body }) => {
      if (!(await prisma.spot.findUnique({ where: { id: params.spotId }, select: { id: true } }))) throw notFound("Spot");
      const spot = await prisma.spot.update({ where: { id: params.spotId }, data: body });
      console.info(`[admin] spot ${spot.id} updated ${Object.keys(body).join(",")} by=${user.id}`);
      return (await describeSpots([spot]))[0]!;
    },
  });
}
