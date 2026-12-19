import { prisma, Prisma, type City } from "@stroybazaar/db";
import { conflict, forbidden, notFound, z, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import * as S from "../schemas";
import { rfqInclude, serializeRfq } from "../serializers";
import { SupplierHeader, type SupplierHeaders, supplierOf } from "../supplier";

const UNDECIDED = { status: { in: ["open", "quoted"] } } satisfies Prisma.RfqWhereInput;

/**
 * Requests a supplier may see: undecided ones from cities it serves, plus any it quoted on.
 * A supplier that leaves a city keeps the requests it already quoted on there.
 */
const visibleTo = (supplierId: string, cities: City[]): Prisma.RfqWhereInput => ({
  OR: [{ ...UNDECIDED, city: { in: cities } }, { quotes: { some: { supplierId } } }],
});

export function filterFor(
  supplierId: string,
  cities: City[],
  filter: z.infer<typeof S.RfqFilter> | undefined,
): Prisma.RfqWhereInput {
  const quotedByMe = { quotes: { some: { supplierId } } };
  switch (filter) {
    case "open":
      return { ...UNDECIDED, city: { in: cities }, quotes: { none: { supplierId } } };
    case "quoted":
      return { ...UNDECIDED, ...quotedByMe };
    case "won":
    case "lost":
      // Narrowed to won/lost after loading, since Prisma cannot compare two columns.
      return { status: "awarded", ...quotedByMe };
    default:
      return visibleTo(supplierId, cities);
  }
}

async function visibleRfq(user: AuthUser, rfqId: string, headers: SupplierHeaders) {
  const { id: supplierId, cities } = await supplierOf(user, headers);
  const rfq = await prisma.rfq.findFirst({ where: { id: rfqId, ...visibleTo(supplierId, cities) }, include: rfqInclude });
  if (!rfq) throw notFound("RFQ");
  return { rfq, supplierId };
}

export function registerRfqRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/rfqs",
    tags: ["Quote requests"],
    summary: "List buyers' quote requests",
    description:
      "Without `filter`: every undecided request from a city you serve, plus any you quoted on. You only ever see your own quote; other suppliers' quotes are counted in `quoteCount`.",
    access: "authenticated",
    headers: SupplierHeader,
    query: z.object({ filter: S.RfqFilter.optional() }),
    response: { status: 200, description: "OK, newest first.", schema: z.array(S.RFQ) },
    errors: [403, 409],
    handler: async ({ user, headers, query }) => {
      const { id: supplierId, cities } = await supplierOf(user, headers);
      const rfqs = await prisma.rfq.findMany({
        where: filterFor(supplierId, cities, query.filter),
        include: rfqInclude,
        orderBy: { createdAt: "desc" },
      });
      return rfqs
        .map((rfq) => serializeRfq(rfq, supplierId))
        .filter((rfq) => (query.filter === "won" ? rfq.awardedToMe : query.filter === "lost" ? !rfq.awardedToMe : true));
    },
  });

  api.route({
    method: "get",
    path: "/rfqs/{rfqId}",
    tags: ["Quote requests"],
    summary: "Get one quote request",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.RfqParams,
    response: { status: 200, description: "OK.", schema: S.RFQ },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const { rfq, supplierId } = await visibleRfq(user, params.rfqId, headers);
      return serializeRfq(rfq, supplierId);
    },
  });

  api.route({
    method: "post",
    path: "/rfqs/{rfqId}/quotes",
    tags: ["Quote requests"],
    summary: "Send your quote",
    description: "Verified suppliers only, one quote per request. The request's status becomes `quoted`.",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.RfqParams,
    body: S.CreateQuoteRequest,
    response: { status: 201, description: "Quote sent; returns the updated request.", schema: S.RFQ },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const supplier = await supplierOf(user, headers);
      if (supplier.status !== "verified") {
        throw forbidden("Only verified suppliers can submit quotes.", "SUPPLIER_NOT_VERIFIED");
      }
      const { rfq } = await visibleRfq(user, params.rfqId, headers);
      if (rfq.status === "awarded") throw conflict("RFQ_CLOSED", "This request has already been awarded.");

      try {
        await prisma.$transaction([
          prisma.quote.create({ data: { ...body, rfqId: rfq.id, supplierId: supplier.id } }),
          prisma.rfq.updateMany({ where: { id: rfq.id, status: "open" }, data: { status: "quoted" } }),
        ]);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw conflict("QUOTE_ALREADY_SUBMITTED", "You have already quoted on this request.");
        }
        throw error;
      }
      const updated = await visibleRfq(user, rfq.id, headers);
      return serializeRfq(updated.rfq, supplier.id);
    },
  });
}
