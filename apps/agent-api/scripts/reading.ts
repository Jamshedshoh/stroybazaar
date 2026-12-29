import { prisma } from "@stroybazaar/db";
import { foldText, rankProducts, type ProductCard, type Text3 } from "@stroybazaar/shared";
import type { Ask } from "../src/claude";
import { addMessage } from "../src/conversations";
import { costUsd } from "../src/cost";
import type { Caller } from "../src/mcp";
import { runTurn } from "../src/turn";

/** One line of expected.csv: a photo, what the supplier would write with it, and what the card should say. */
export type Row = {
  file: string;
  note: string;
  name: string;
  /** Null when neither the photo nor the note gives one: a card with a price is then wrong. */
  price: number | null;
  /** Id or name; empty when it doesn't matter. */
  unit: string;
  subgroup: string;
  language: string;
  handwritten: boolean;
};

const COLUMNS = ["file", "note", "name", "price", "unit", "subgroup", "language", "handwritten"] as const;

function cells(line: string, separator: string): string[] {
  const found: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"' && quoted && line[i + 1] === '"') { cell += c; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === separator && !quoted) { found.push(cell); cell = ""; }
    else cell += c;
  }
  return [...found, cell].map((text) => text.trim());
}

/** expected.csv as Excel saves it: with commas or semicolons. */
export function readRows(csv: string): Row[] {
  const [head = "", ...lines] = csv.replace(/^\ufeff/, "").split(/\r?\n/).filter((line) => line.trim());
  const separator = head.includes(";") ? ";" : ",";
  const columns = cells(head, separator).map((name) => name.toLowerCase());
  for (const name of COLUMNS) if (!columns.includes(name)) throw new Error(`expected.csv has no column "${name}"`);
  return lines.map((line) => {
    const values = cells(line, separator);
    const get = (name: (typeof COLUMNS)[number]) => values[columns.indexOf(name)] ?? "";
    const price = get("price").replace(/\s/g, "").replace(",", ".");
    if (price && !Number.isFinite(Number(price))) throw new Error(`expected.csv: "${get("price")}" isn't a price (${get("file")})`);
    return {
      file: get("file"), note: get("note"), name: get("name"), price: price ? Number(price) : null, unit: get("unit"), subgroup: get("subgroup"),
      language: get("language").toLowerCase(), handwritten: /^(yes|да|ҳа|1|true)$/i.test(get("handwritten")),
    };
  });
}

export type Verdict = { name: boolean; price: "right" | "wrong" | "blank"; unit: boolean; subgroup: boolean };

const namesOf = (name: Text3) => [name.ru, name.tj, name.en];
const oneOf = (expected: string, answers: (string | null | undefined)[]) => !expected || answers.some((a) => !!a && foldText(a) === foldText(expected));

export function judge(row: Row, card: ProductCard | null): Verdict {
  if (!card) return { name: false, price: row.price === null ? "right" : "blank", unit: false, subgroup: false };
  const { draft } = card;
  return {
    // Every word of the expected name, in any one language.
    name: rankProducts(row.name, [{ id: "x", name: namesOf(draft.name), other: [] }]).length > 0,
    price: draft.price === row.price ? "right" : draft.price === null ? "blank" : "wrong",
    unit: oneOf(row.unit, [draft.unitId, ...(card.unit ? namesOf(card.unit) : [])]),
    subgroup: oneOf(row.subgroup, [draft.subgroupId, ...(card.path.length ? namesOf(card.path.at(-1)!) : [])]),
  };
}

export type Sample = { row: Row; photo: Buffer | null };
export type Result = { model: string; row: Row; card: ProductCard | null; verdict: Verdict; said: string; usd: number; seconds: number; failure: string | null; skipped: boolean };

/** More than one request here can cost, so money set aside for the requests under way keeps the total under the limit. */
const RESERVE_USD = 0.4;

export async function runReadingTest(options: {
  samples: Sample[];
  models: string[];
  ask: Ask;
  mcpUrl: string;
  maxUsd: number;
  atOnce: number;
  caller: Caller;
  userId: string;
  onResult?: (result: Result) => void;
}): Promise<Result[]> {
  const { samples, models, mcpUrl, caller, maxUsd } = options;
  const owner = { supplierId: caller.supplierId, userId: options.userId };
  /** In place of the person's id on the usage rows, to remove only these afterwards. */
  const marker = `reading-test-${Date.now()}`;
  let spent = 0;
  let underWay = 0;

  async function one(model: string, { row, photo }: Sample): Promise<Result> {
    let usd = 0;
    let skipped = false;
    const ask: Ask = async (params) => {
      // `limit` has just set the money aside.
      try {
        const answer = await options.ask(params);
        const cost = costUsd(answer.model, answer.usage);
        usd += cost;
        spent += cost;
        return answer;
      } finally {
        underWay--;
      }
    };
    const limit = async () => {
      while (spent + (underWay + 1) * RESERVE_USD > maxUsd) {
        if (!underWay) {
          skipped = true;
          return "daily_limit" as const;
        }
        // Most of the money set aside comes back when a request under way is done.
        await new Promise((done) => setTimeout(done, 50));
      }
      underWay++;
      return null;
    };

    const started = Date.now();
    const conversation = await prisma.assistantConversation.create({ data: owner });
    try {
      const fileIds = photo ? [(await prisma.assistantFile.create({ data: { ...owner, mime: "image/jpeg", bytes: new Uint8Array(photo) } })).id] : [];
      await addMessage(conversation.id, owner, { text: row.note, fileIds, page: { screen: "products" }, locale: row.language === "tj" ? "tj" : "ru" });
      await runTurn({ ask, mcpUrl, model, limit }, conversation.id, caller, marker);
      const after = await prisma.assistantConversation.findUniqueOrThrow({
        where: { id: conversation.id },
        include: { cards: { where: { status: "open" }, orderBy: { createdAt: "desc" }, take: 1 }, messages: { where: { role: "assistant", shown: { not: null } }, orderBy: { seq: "desc" }, take: 1 } },
      });
      const found = after.cards[0]?.card as unknown as ProductCard | undefined;
      const card = found?.kind === "product" ? found : null;
      return { model, row, card, verdict: judge(row, card), said: after.messages[0]?.shown ?? "", usd, seconds: (Date.now() - started) / 1000, failure: after.failure, skipped };
    } finally {
      await prisma.assistantConversation.delete({ where: { id: conversation.id } });
    }
  }

  const queue = models.flatMap((model) => samples.map((sample) => ({ model, sample })));
  const results: Result[] = Array(queue.length);
  let next = 0;
  try {
    await Promise.all(
      Array.from({ length: options.atOnce }, async () => {
        while (next < queue.length) {
          const at = next++;
          const { model, sample } = queue[at]!;
          results[at] = await one(model, sample);
          options.onResult?.(results[at]!);
        }
      }),
    );
  } finally {
    await prisma.assistantUsage.deleteMany({ where: { userId: marker } });
  }
  return results;
}

/** Per model: all samples, then the Tajik and the handwritten ones. Samples skipped for money aren't counted. */
export function summarize(results: Result[]) {
  const groups: [string, (row: Row) => boolean][] = [["all", () => true], ["Tajik", (row) => row.language === "tj"], ["handwritten", (row) => row.handwritten]];
  return [...new Set(results.map((r) => r.model))].flatMap((model) =>
    groups.map(([group, belongs]) => {
      const mine = results.filter((r) => r.model === model && !r.skipped && belongs(r.row));
      const count = (test: (r: Result) => boolean) => mine.filter(test).length;
      const each = (value: (r: Result) => number) => (mine.length ? mine.reduce((sum, r) => sum + value(r), 0) / mine.length : 0);
      return {
        model, group, rows: mine.length,
        name: count((r) => r.verdict.name), unit: count((r) => r.verdict.unit), subgroup: count((r) => r.verdict.subgroup),
        price: count((r) => r.verdict.price === "right"), priceBlank: count((r) => r.verdict.price === "blank"), priceWrong: count((r) => r.verdict.price === "wrong"),
        failed: count((r) => r.failure !== null), usdEach: each((r) => r.usd), secondsEach: each((r) => r.seconds),
      };
    }),
  );
}
