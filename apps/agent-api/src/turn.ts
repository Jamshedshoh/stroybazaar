import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { prisma, type Prisma } from "@stroybazaar/db";
import type { AssistantCard } from "@stroybazaar/shared";
import { holdToChat } from "./cards";
import { describeError, isOldThinking, requestSettings, withoutOldThinking, type Answer, type Ask, type AskParams } from "./claude";
import { costUsd } from "./cost";
import { premiumAccess } from "@stroybazaar/server";
import { loadSettings, reachedLimit, type LimitReason } from "./limits";
import { connectTools, type Caller } from "./mcp";
import { SYSTEM_PROMPT } from "./prompt";

type MessageParam = Anthropic.Beta.BetaMessageParam;
export type PhotoBlock = { type: "photo"; fileId: string };
type StoredContent = string | (PhotoBlock | Anthropic.Beta.BetaContentBlockParam)[];

const MAX_REQUESTS = 12;
const TURN_MS = 5 * 60_000;
/** Longer than any turn can take: past it, the server working on it is gone. */
export const STALE_MS = 15 * 60_000;

export type Failure = "error" | "daily_limit" | "monthly_limit";
class TurnFailed extends Error {
  constructor(readonly failure: Failure, message: string) {
    super(message);
  }
}

export const photosOf = (content: Prisma.JsonValue) =>
  Array.isArray(content) ? (content as PhotoBlock[]).filter((block) => block.type === "photo").map((block) => block.fileId) : [];

/** The stored history as Claude takes it: exactly as before, with the photos' bytes put back. */
async function loadHistory(conversationId: string): Promise<{ messages: MessageParam[]; typed: string[]; fileIds: string[]; nextSeq: number }> {
  const [rows, files] = await Promise.all([
    prisma.assistantMessage.findMany({ where: { conversationId }, orderBy: { seq: "asc" } }),
    prisma.assistantFile.findMany({ where: { conversationId } }),
  ]);
  const byId = new Map(files.map((file) => [file.id, file]));
  const messages = rows.map((row): MessageParam => {
    const content = row.content as unknown as StoredContent;
    if (typeof content === "string") return { role: row.role, content } as MessageParam;
    return {
      role: row.role,
      content: content.map((block) => {
        if (block.type !== "photo") return block;
        const file = byId.get(block.fileId)!;
        return { type: "image", source: { type: "base64", media_type: file.mime, data: Buffer.from(file.bytes).toString("base64") } };
      }),
    } as MessageParam;
  });
  return {
    messages,
    typed: rows.filter((row) => row.role === "user" && row.shown !== null).map((row) => row.shown!),
    fileIds: files.map((file) => file.id),
    nextSeq: (rows.at(-1)?.seq ?? 0) + 1,
  };
}

const textOf = (answer: Answer) =>
  answer.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .trim();

/** Claude refuses a history with an empty message in it, and may have nothing to add to a card. */
const withText = (content: Anthropic.Beta.BetaContentBlockParam[]): Anthropic.Beta.BetaContentBlockParam[] => [
  ...content.filter((block) => block.type !== "text" || block.text.trim()),
  { type: "text", text: "(The supplier sees the card.)" },
];

/** Stores a prepared card. A newer version takes the old one's place, as long as nobody has tapped it. */
async function storeCard(tx: Prisma.TransactionClient, conversationId: string, turnSeq: number, id: string, card: AssistantCard, replaces?: unknown) {
  const open = { conversationId, status: { in: ["open", "failed"] } } satisfies Prisma.AssistantCardWhereInput;
  if (card.kind === "order_move") {
    await tx.assistantCard.updateMany({ where: { ...open, card: { path: ["orderId"], equals: card.orderId } }, data: { status: "replaced" } });
  } else if (typeof replaces === "string") {
    await tx.assistantCard.updateMany({ where: { ...open, id: replaces }, data: { status: "replaced" } });
  }
  await tx.assistantCard.create({ data: { id, conversationId, turnSeq, card: card as unknown as Prisma.InputJsonValue } });
}

export type TurnOptions = {
  ask: Ask;
  mcpUrl: string;
  /** The admins' choice when left out (the reading test names its own). */
  model?: string;
  /** Asked before every request; the admins' limits when left out (the reading test keeps to its own). */
  limit?: (supplierId: string) => Promise<LimitReason | null>;
};

/**
 * Answers the last message of a conversation that `workingSince` has claimed. What Claude and the tools say is stored
 * as it comes, and `failure` says why there is no answer. Never throws.
 */
export async function runTurn(options: TurnOptions, conversationId: string, caller: Caller, userId: string): Promise<void> {
  let failure: Failure | null = null;
  try {
    await converse(options, conversationId, caller, userId);
  } catch (error) {
    failure = error instanceof TurnFailed ? error.failure : "error";
    if (failure === "error") console.error(`assistant turn failed: ${error instanceof TurnFailed ? error.message : describeError(error)}`);
  }
  try {
    await prisma.assistantConversation.updateMany({ where: { id: conversationId }, data: { workingSince: null, failure } });
  } catch (error) {
    // The conversation is free again after STALE_MS.
    console.error(`assistant turn couldn't be closed: ${describeError(error)}`);
  }
}

async function converse({ ask, mcpUrl, model: named, limit: limitOf = reachedLimit }: TurnOptions, conversationId: string, caller: Caller, userId: string) {
  const started = Date.now();
  // The same one for the whole answer.
  const model = named ?? (await loadSettings()).model;
  const { hasPass: onPass } = await premiumAccess(caller.supplierId, "assistant");
  const history = await loadHistory(conversationId);
  const { messages, typed, fileIds } = history;
  let seq = history.nextSeq;
  // The supplier's message and the context after it are the last two rows.
  const turnSeq = seq - 2;
  const tools = await connectTools(mcpUrl, caller);
  let dropOldThinking = false;
  try {
    for (let request = 0; request < MAX_REQUESTS; request++) {
      const limit = await limitOf(caller.supplierId);
      if (limit) throw new TurnFailed(limit, limit);
      if (Date.now() - started > TURN_MS) throw new TurnFailed("error", "it took too long");

      const params: AskParams = { ...requestSettings(model), system: SYSTEM_PROMPT, tools: tools.tools, messages };
      const answer = await ask(dropOldThinking ? withoutOldThinking(params) : params).catch((error) => {
        if (dropOldThinking || !isOldThinking(error)) throw error;
        dropOldThinking = true;
        return ask(withoutOldThinking(params));
      });
      const { usage } = answer;
      await prisma.assistantUsage.create({
        data: {
          supplierId: caller.supplierId,
          userId,
          model: answer.model,
          inputTokens: usage.input_tokens,
          outputTokens: usage.output_tokens,
          cacheReadTokens: usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
          costUsd: costUsd(answer.model, usage),
          onPass,
        },
      });

      const said = textOf(answer) || null;
      const content = answer.content as unknown as Anthropic.Beta.BetaContentBlockParam[];
      if (answer.stop_reason === "end_turn") {
        if (!said && !(await prisma.assistantCard.count({ where: { conversationId, turnSeq } }))) throw new TurnFailed("error", "an empty answer");
        await prisma.assistantMessage.create({ data: { conversationId, seq, role: "assistant", content: (said ? content : withText(content)) as unknown as Prisma.InputJsonValue, shown: said } });
        return;
      }
      // Anything but tool_use may have cut a tool call short: run none of them, and keep none of it.
      if (answer.stop_reason !== "tool_use") throw new TurnFailed("error", `stopped: ${answer.stop_reason}`);

      const calls = answer.content.filter((block) => block.type === "tool_use");
      const cards: { id: string; card: AssistantCard; replaces: unknown }[] = [];
      const results = await Promise.all(
        calls.map(async (call): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
          const result = await tools.call(call.name, call.input);
          let text = result.text;
          if (result.card) {
            const { card, note } = holdToChat(result.card, { typed, fileIds });
            const id = randomUUID();
            cards.push({ id, card, replaces: (call.input as { replacesCardId?: unknown }).replacesCardId });
            text = JSON.stringify({ cardId: id, card, note, shown: "The supplier sees this card. Nothing is saved until they tap it." });
          }
          return { type: "tool_result", tool_use_id: call.id, content: text, ...(result.isError && { is_error: true }) };
        }),
      );
      // Together, so that a restart never leaves a tool call without its result.
      await prisma.$transaction(async (tx) => {
        await tx.assistantMessage.createMany({
          data: [
            { conversationId, seq, role: "assistant", content: content as unknown as Prisma.InputJsonValue, shown: said },
            { conversationId, seq: seq + 1, role: "user", content: results as unknown as Prisma.InputJsonValue },
          ],
        });
        for (const { id, card, replaces } of cards) await storeCard(tx, conversationId, turnSeq, id, card, replaces);
      });
      seq += 2;
      messages.push({ role: "assistant", content }, { role: "user", content: results });
    }
    throw new TurnFailed("error", `no answer after ${MAX_REQUESTS} requests`);
  } finally {
    await tools.close().catch(() => {});
  }
}
