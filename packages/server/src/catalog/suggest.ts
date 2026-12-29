// Products offered while a buyer types what they need, for a quote request.
import { prisma, type City, type Prisma } from "@stroybazaar/db";
import { rankProducts } from "@stroybazaar/shared";
import { listedProductWhere } from "./nodes";
import { catalogDisplay, unitNameInclude, unitNameOf } from "./products";

const words = (value: Prisma.JsonValue | null): string[] =>
  value && typeof value === "object" && !Array.isArray(value) ? Object.values(value).filter((v): v is string => typeof v === "string") : [];

/** The listed products of suppliers delivering to `city` that fit `search`, best first (see `rankProducts`). */
export async function suggestProducts(search: string, { city, limit }: { city: City; limit: number }) {
  const products = await prisma.product.findMany({
    where: listedProductWhere(city),
    select: {
      id: true,
      name: true,
      attributes: true,
      subgroupId: true,
      unitId: true,
      specs: true,
      legacyUnit: true,
      supplier: { select: { name: true } },
      ...unitNameInclude,
    },
  });
  const display = await catalogDisplay(products);
  const byId = new Map(products.map((product, i) => [product.id, { product, path: display[i]!.path }]));
  const ids = rankProducts(
    search,
    products.map((product, i) => ({
      id: product.id,
      name: words(product.name),
      other: [
        ...words(product.attributes),
        ...display[i]!.path.flatMap((node) => words(node.name)),
        ...display[i]!.specs.flatMap((spec) => [
          ...(spec.values ?? []).flatMap((value) => words(value.name)),
          ...(spec.number === undefined ? [] : [`${spec.number} ${spec.unit ?? ""}`]),
          ...(spec.text ? [spec.text] : []),
        ]),
      ],
    })),
    limit,
  );
  return ids.map((id) => {
    const { product, path } = byId.get(id)!;
    return { id, name: product.name, unit: unitNameOf(product), supplierName: product.supplier.name, category: path[0]?.name ?? null };
  });
}
