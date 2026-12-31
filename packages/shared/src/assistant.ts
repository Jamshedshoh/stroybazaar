// The suppliers' assistant: what its cards hold, shared by mcp-server (which prepares them), agent-api
// (which checks and saves them) and both chat screens.
import type { City } from "./cities";
import { missingRequired, type Specs, type SubgroupField } from "./catalog";

export type Text3 = { en: string; ru: string; tj: string };

/** Where a price came from: the supplier's own words, or a photo (to be checked by the supplier). */
export type PriceSource = "typed" | "photo";

export type ProductDraft = {
  name: Text3;
  attributes: Text3;
  subgroupId: string | null;
  unitId: string | null;
  specs: Record<string, unknown>;
  /** What the product is, in a catch-all subgroup. */
  classNote: string | null;
  /** Null when the supplier hasn't said: never guessed. */
  price: number | null;
  priceSource: PriceSource | null;
  stock: number | null;
  /** The chat photo to use as the product's picture. */
  photoId: string | null;
};

/** What still stops "Add it": "name", "subgroup", "unit", "classNote", "price", "stock" or `spec:${label key}`. */
export type Need = string;

export type ProductCard = {
  kind: "product";
  draft: ProductDraft;
  /** The category, group and subgroup, for showing. */
  path: Text3[];
  unit: Text3 | null;
  needs: Need[];
  /** The supplier's own products that look the same. */
  similar: { id: string; name: Text3 }[];
};

export type OrderMoveCard = {
  kind: "order_move";
  orderId: string;
  from: string;
  to: "confirmed" | "out_for_delivery" | "delivered";
  total: number;
  /** The city's code, named by the screen in its own language. */
  city: City;
  address: string;
  /** The buyer picks it up at `address`. */
  pickup?: true;
  lines: { name: Text3; quantity: number; unit: Text3 }[];
};

export type AssistantCard = ProductCard | OrderMoveCard;

/** What the supplier has open beside the chat. */
export type AssistantPage = { screen: "products" | "product" | "orders" | "order" | "other"; id?: string };

/** What a product still lacks before it can be added. `fallback`: its subgroup is a catch-all, which needs a note. */
export function productNeeds(draft: ProductDraft, labels: SubgroupField[], fallback = false): Need[] {
  const needs: Need[] = [];
  if (!draft.name.en.trim() || !draft.name.ru.trim() || !draft.name.tj.trim()) needs.push("name");
  if (!draft.subgroupId) needs.push("subgroup");
  if (fallback && !draft.classNote?.trim()) needs.push("classNote");
  needs.push(...missingRequired(labels, draft.specs as Specs).map((key) => `spec:${key}`));
  if (!draft.unitId) needs.push("unit");
  if (draft.price === null || !(draft.price > 0)) needs.push("price");
  if (draft.stock === null || !Number.isInteger(draft.stock) || draft.stock < 0) needs.push("stock");
  return needs;
}

// Digits with separators inside ("72", "72,50", "1 500"), not part of a word or grade before them ("М400", "ПФ-115").
const NUMBERS = /(?<![\p{L}\p{N}]|\p{L}[-–.,])\d+(?:[ \u00a0\u202f.,]\d+)*/gu;
/** A word written straight after a number is part of it only when it is money or "thousand": "72с", not "12мм". */
const AFTER = /^\p{L}+/u;
const MONEY = /^(с|сом|сомон|сомона|сомони|сомонӣ|смн|tjs|som|somon|somoni)$/iu;
const THOUSAND = /^\s*(тыс|тысяч|тысячи|тысяча|ҳазор|хазор)(?!\p{L})/iu;

/** Every number a run like "1 500" or "72,50" may stand for. */
function readings(run: string): number[] {
  const parts = run.split(/[ \u00a0\u202f]/);
  const found: number[] = [];
  for (let from = 0; from < parts.length; from++) {
    for (let to = from; to < parts.length; to++) {
      const grouped = parts.slice(from + 1, to + 1).every((part) => /^\d{3}(?!\d)/.test(part));
      if (!grouped) break;
      const text = parts.slice(from, to + 1).join("");
      if (/^\d+([.,]\d{1,2})?$/.test(text)) found.push(Number(text.replace(",", ".")));
      if (/^\d{1,3}([.,]\d{3})+$/.test(text)) found.push(Number(text.replace(/[.,]/g, "")));
    }
  }
  return found;
}

/** How often `price` is written as a number in what the supplier typed: "72", "72,50", "1 500", "1500 сомони", "1,5 тыс". */
export function timesTyped(price: number, texts: string[]): number {
  const same = (n: number) => Math.abs(n - price) < 0.005;
  return texts.flatMap((text) =>
    [...text.matchAll(NUMBERS)].filter((match) => {
      const rest = text.slice((match.index ?? 0) + match[0].length);
      const numbers = readings(match[0]);
      if (THOUSAND.test(rest)) return numbers.some((n) => same(n * 1000));
      const glued = rest.match(AFTER)?.[0];
      return (!glued || MONEY.test(glued)) && numbers.some(same);
    }),
  ).length;
}
export const priceWasTyped = (price: number, texts: string[]) => timesTyped(price, texts) > 0;

/** One message on its way. Its id lets the server take it once, however often it is sent. */
export type SendAttempt = { id: string; text: string; fileIds: string[] };
/** The attempt to send this: the last one again when nothing in it changed (its answer may have been lost), else a new one. */
export function attemptFor(last: SendAttempt | null, text: string, fileIds: string[]): SendAttempt {
  if (last && last.text === text && last.fileIds.join() === fileIds.join()) return last;
  // Not crypto.randomUUID: React Native and pages opened over http don't have it. The id only has to be new.
  const id = Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
  return { id, text, fileIds };
}

/** The page open beside the chat, from its path. The site and the mobile app name their pages alike. */
export function pageOf(pathname: string): AssistantPage {
  const [section, id] = pathname.split("/").filter(Boolean);
  if (section !== "products" && section !== "orders") return { screen: "other" };
  // "new" is the empty form; anything that can't be an id isn't one.
  if (!id || id === "new" || !/^[\w-]{1,100}$/.test(id)) return { screen: section };
  return { screen: section === "products" ? "product" : "order", id };
}

/** The buttons offered before the first message. */
export type Starter = "addProduct" | "whatsNew" | "waiting" | "moveOrder";
export function startersFor(page: AssistantPage): Starter[] {
  if (page.screen === "products") return ["addProduct"];
  if (page.screen === "orders") return ["whatsNew", "waiting"];
  if (page.screen === "order") return ["moveOrder"];
  return ["addProduct", "whatsNew"];
}

/** How long to wait before asking again whether the assistant has answered. */
export const nextPoll = (startedAt: number, now: number): number => (now - startedAt < 20_000 ? 1000 : 3000);

type ChatCards = { id: string; cards: { id: string; status: string }[] };
/** Cards that became done since `before`: what the page beside the chat must reload for. */
export function newlyDone(before: ChatCards | null, after: ChatCards): string[] {
  if (before?.id !== after.id) return [];
  const wasDone = new Set(before.cards.filter((card) => card.status === "done").map((card) => card.id));
  return after.cards.filter((card) => card.status === "done" && !wasDone.has(card.id)).map((card) => card.id);
}
