import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupplierApi } from "@stroybazaar/api-client";
import { rankProducts, type AssistantCard } from "@stroybazaar/shared";
import { z } from "zod";
import { addressOf, prepareOrderMove, prepareProduct } from "./prepare";
import { ToolProblem, type Reader } from "./supplier-api";

const LIST_MAX = 30;
const Text3 = z.object({ en: z.string().max(200), ru: z.string().max(200), tj: z.string().max(200) });
const Id = z.string().min(1).max(100);
const OrderStatus = z.enum(["placed", "confirmed", "out_for_delivery", "delivered", "confirmed_receipt"]);

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const prepared = (card: AssistantCard) => ({ ...json({ card, shown: "The supplier sees this card. Nothing is saved until they tap it." }), structuredContent: { card } });

/** Runs a tool; what can't be done comes back as a short sentence for the assistant. */
async function answer<T extends object>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof ToolProblem)) console.error(`tool failed: ${error instanceof Error ? error.name : "error"}`);
    return { isError: true, content: [{ type: "text" as const, text: error instanceof ToolProblem ? error.message : "This didn't work. Try again." }] };
  }
}

const orderSummary = (order: SupplierApi["Order"]) => ({
  id: order.id,
  status: order.status,
  nextStatus: order.nextStatus,
  total: order.total,
  // Products and the delivery price together; the same as `total` when delivery costs the buyer nothing.
  finalTotal: order.finalTotal,
  deliveryPrice: order.delivery && { state: order.delivery.state, price: order.delivery.price, buyerSaidNo: order.delivery.declineNote },
  createdAt: order.createdAt,
  // supplier: free delivery; supplier_priced: the supplier delivers for a price the buyer accepts; pickup: the buyer comes for it.
  way: order.way,
  address: `${order.city}, ${addressOf(order).address}`,
  lines: order.lines.map((line) => ({ name: line.productName.ru, quantity: line.quantity, unit: line.unit.ru, unitPrice: line.unitPrice })),
});

/** The assistant's tools. They look things up and prepare cards; none of them saves anything. */
export function createToolServer(api: Reader) {
  const server = new McpServer({ name: "stroybazaar", version: "1.0.0" });
  const annotations = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    "search_subgroups",
    {
      description:
        "Find where a product belongs in the catalog by words, in Russian, Tajik or English. Every word must match, so start with one general word (\"цемент\", \"кабель\") rather than a full product name. Returns at most 20 subgroups with their path.",
      inputSchema: { words: z.string().trim().min(1).max(100) },
      annotations,
    },
    ({ words }) =>
      answer(async () => json((await api.searchSubgroups(words)).map((s) => ({ id: s.id, path: s.path.map((node) => node.name.ru).join(" > "), catchAll: s.fallback })))),
  );

  server.registerTool(
    "browse_catalog",
    {
      description: "The catalog's categories, or what is inside one category or group. Use it when search_subgroups finds nothing that fits.",
      inputSchema: { parentId: Id.optional() },
      annotations,
    },
    ({ parentId }) =>
      answer(async () => {
        const nodes = await api.nodes(parentId);
        if (!nodes) throw new ToolProblem(`parentId: there is no category or group "${parentId}".`);
        return json(nodes.map((node) => ({ id: node.id, name: node.name.ru, level: node.level, catchAll: node.fallback })));
      }),
  );

  server.registerTool(
    "get_subgroup",
    {
      description:
        "The fields a subgroup's products are described by: which are required, and the value keys to choose from. Call it before prepare_product. A catch-all subgroup also needs a classNote saying what the product is.",
      inputSchema: { subgroupId: Id },
      annotations,
    },
    ({ subgroupId }) =>
      answer(async () => {
        const subgroup = await api.subgroup(subgroupId);
        if (!subgroup) throw new ToolProblem(`subgroupId: there is no subgroup "${subgroupId}".`);
        return json({
          id: subgroup.id,
          name: subgroup.name,
          catchAll: subgroup.fallback,
          fields: subgroup.labels.map((label) => ({
            key: label.key,
            name: label.name.ru,
            type: label.fieldType,
            unit: label.unit,
            requirement: label.requirement,
            condition: label.condition,
            values: label.values.map((value) => ({ key: value.key, name: value.name.ru })),
          })),
        });
      }),
  );

  server.registerTool(
    "list_units",
    { description: "The units products are sold in, with the words people use for them.", inputSchema: {}, annotations },
    () => answer(async () => json((await api.units()).map((unit) => ({ id: unit.id, name: unit.name.ru, words: unit.aliases })))),
  );

  server.registerTool(
    "list_my_products",
    {
      description: `The supplier's own products with price, unit and stock, newest first or best match first. At most ${LIST_MAX}; \`total\` says how many there are.`,
      inputSchema: { search: z.string().trim().max(100).optional() },
      annotations,
    },
    ({ search }) =>
      answer(async () => {
        const products = await api.products();
        const byId = new Map(products.map((p) => [p.id, p]));
        const found = search
          ? rankProducts(search, products.map((p) => ({ id: p.id, name: [p.name.ru, p.name.tj, p.name.en], other: [] })), products.length).map((id) => byId.get(id)!)
          : products;
        return json({
          total: found.length,
          products: found.slice(0, LIST_MAX).map((p) => ({ id: p.id, name: p.name.ru, price: p.price, unit: p.unit.ru, stock: p.stock, active: p.active })),
        });
      }),
  );

  server.registerTool(
    "list_orders",
    {
      description:
        "Orders placed with the supplier, newest first. Status \"placed\" is new and waiting for the supplier to confirm. `total` says how many there are. Buyers' names and phones aren't available.",
      inputSchema: { status: OrderStatus.optional(), limit: z.number().int().min(1).max(LIST_MAX).optional() },
      annotations,
    },
    ({ status, limit }) =>
      answer(async () => {
        const orders = await api.orders(status);
        return json({ total: orders.length, orders: orders.slice(0, limit ?? 10).map(orderSummary) });
      }),
  );

  server.registerTool(
    "get_order",
    { description: "One order by its number.", inputSchema: { orderId: Id }, annotations },
    ({ orderId }) =>
      answer(async () => {
        const order = await api.order(orderId);
        if (!order) throw new ToolProblem(`This supplier has no order "${orderId}".`);
        return json(orderSummary(order));
      }),
  );

  server.registerTool(
    "prepare_product",
    {
      description:
        "Show the supplier a card with a new product, for them to check, change and add with a tap. It saves nothing. Call it as soon as you know what the product is, even when something is missing: the card shows what it still needs. Call it again with everything when the supplier tells you more.",
      inputSchema: {
        name: Text3.describe("The product's name in English, Russian and Tajik: what it is, then brand, grade and size as given"),
        attributes: Text3.describe("One short line of details buyers care about, in the three languages; empty strings when there is nothing to add"),
        subgroupId: Id.nullable().describe("From search_subgroups or browse_catalog; null when none fits"),
        unitId: Id.nullable().describe("From list_units; null when it isn't clear what one price buys"),
        specs: z.record(z.string(), z.unknown()).describe("Field key to value key, list of value keys, number, true/false or text, as get_subgroup lists them. Only what the supplier or the photo says."),
        classNote: z.string().max(200).nullable().describe("What the product is; only in a catch-all subgroup"),
        price: z.number().positive().nullable().describe("Somoni for one unit. Null unless the supplier wrote it or it is readable in their photo. Never estimate."),
        priceSource: z.enum(["typed", "photo"]).nullable().describe("Where the price is from; null without a price"),
        stock: z.number().int().min(0).nullable().describe("How many units they have; null unless they said"),
        photoId: Id.nullable().describe("The id of the chat photo that shows the product itself; null for a price list or a document"),
        replacesCardId: Id.optional().describe("When this is a new version of a card you prepared earlier in this chat: that card's cardId"),
      },
      annotations,
    },
    // agent-api keeps the cards, so it is the one that takes the old card away.
    ({ replacesCardId: _replaced, ...draft }) => answer(async () => prepared(await prepareProduct(api, draft))),
  );

  server.registerTool(
    "prepare_order_move",
    {
      description: "Show the supplier a card that moves an order to its next step (placed, confirmed, out for delivery, delivered), for them to tap. It changes nothing by itself.",
      inputSchema: { orderId: Id },
      annotations,
    },
    ({ orderId }) => answer(async () => prepared(await prepareOrderMove(api, orderId))),
  );

  return server;
}
