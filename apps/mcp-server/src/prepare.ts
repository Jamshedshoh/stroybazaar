import { toSubgroupField, type SupplierApi } from "@stroybazaar/api-client";
import { checkSpecs, productNeeds, rankProducts, type OrderMoveCard, type ProductCard, type ProductDraft, type Text3 } from "@stroybazaar/shared";
import { ToolProblem, type Reader } from "./supplier-api";

type Product = SupplierApi["Product"];

const words = (name: Text3) => [name.ru, name.tj, name.en];

/** The supplier's products of the same subgroup whose name holds the draft's name, or is held by it. */
export function similarProducts(draft: ProductDraft, products: Product[]): ProductCard["similar"] {
  const typed = words(draft.name);
  return products
    .filter((product) => product.subgroupId === draft.subgroupId)
    .filter((product) => {
      const listed = words(product.name);
      const holds = (query: string, names: string[]) => rankProducts(query, [{ id: "x", name: names, other: [] }]).length > 0;
      return typed.some((name) => holds(name, listed)) || listed.some((name) => holds(name, typed));
    })
    .slice(0, 3)
    .map(({ id, name }) => ({ id, name }));
}

export async function prepareProduct(api: Reader, draft: ProductDraft): Promise<ProductCard> {
  const [subgroup, units, products] = await Promise.all([
    draft.subgroupId ? api.subgroup(draft.subgroupId) : null,
    api.units(),
    draft.subgroupId ? api.products() : [],
  ]);
  if (draft.subgroupId && !subgroup) throw new ToolProblem(`subgroupId: there is no subgroup "${draft.subgroupId}". Use an id from search_subgroups.`);
  const unit = draft.unitId ? units.find((u) => u.id === draft.unitId) : null;
  if (unit === undefined) throw new ToolProblem(`unitId: there is no unit "${draft.unitId}". Use an id from list_units.`);
  if (!subgroup && Object.keys(draft.specs).length) throw new ToolProblem("specs: choose the subgroup first; its fields are in get_subgroup.");

  const labels = subgroup?.labels.map(toSubgroupField) ?? [];
  const { specs, problems } = checkSpecs(labels, draft.specs);
  if (problems.length) {
    const named = problems.map((p) => `specs.${p.label}: ${p.code}`).join("; ");
    throw new ToolProblem(`${named}. Use only the fields and value keys get_subgroup lists, and leave out what isn't listed.`);
  }
  const checked = { ...draft, specs };
  return {
    kind: "product",
    draft: checked,
    path: subgroup?.path.map((node) => node.name) ?? [],
    unit: unit?.name ?? null,
    needs: productNeeds(checked, labels, subgroup?.fallback),
    similar: similarProducts(checked, products),
  };
}

/** Where an order goes, or where its buyer picks it up. */
export const addressOf = (order: SupplierApi["Order"]) => (order.pickup ? { address: order.pickup.address, pickup: true as const } : { address: order.deliveryAddress });

export async function prepareOrderMove(api: Reader, orderId: string): Promise<OrderMoveCard> {
  const order = await api.order(orderId);
  if (!order) throw new ToolProblem(`This supplier has no order "${orderId}".`);
  if (order.status === "confirmed" && order.delivery && order.delivery.state !== "accepted") {
    throw new ToolProblem(`Order ${order.id} can't be sent yet: the buyer must accept a delivery price first (now: ${order.delivery.state}). The supplier sets the price on the Orders page.`);
  }
  if (!order.nextStatus) throw new ToolProblem(`Order ${order.id} is ${order.status}: there is no next step for the supplier.`);
  return {
    kind: "order_move",
    orderId: order.id,
    from: order.status,
    to: order.nextStatus,
    total: order.total,
    city: order.city,
    ...addressOf(order),
    lines: order.lines.map((line) => ({ name: line.productName, quantity: line.quantity, unit: line.unit })),
  };
}
