import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type Anthropic from "@anthropic-ai/sdk";
import { prisma, type Supplier } from "@stroybazaar/db";
import { createApp as createMcpServer } from "@stroybazaar/mcp-server/app";
import { fakeSupplierApi } from "@stroybazaar/mcp-server/fake-supplier-api";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { createApp } from "../src/app";
import type { AskParams } from "../src/claude";

type Message = Anthropic.Beta.BetaMessage;
type Block = Record<string, unknown> & { type: string };

/** Every request made to "Claude", as sent (copied, so later changes don't show). */
export const asked: AskParams[] = [];
let script: ((params: AskParams) => Message | Promise<Message>)[] = [];
/** What "Claude" answers, one per request. A request past the end of the script fails the turn. */
export const claudeWill = (...answers: (Message | Error | ((params: AskParams) => Message | Promise<Message>))[]) => {
  script = answers.map((answer) => (typeof answer === "function" ? answer : () => { if (answer instanceof Error) throw answer; return answer; }));
};
/** Answers every request the same way. */
export const claudeAlways = (answer: () => Message) => { script = Array.from({ length: 50 }, () => answer); };

export const reply = (content: Block[], stop_reason = "end_turn", usage: Partial<Anthropic.Beta.BetaUsage> = {}): Message =>
  ({
    id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason, stop_sequence: null,
    usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...usage },
  }) as unknown as Message;
export const says = (text: string) => reply([{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text }]);
let toolIds = 0;
export const uses = (...calls: [name: string, input: Record<string, unknown>][]) =>
  reply(calls.map(([name, input]) => ({ type: "tool_use", id: `toolu_${++toolIds}`, name, input })), "tool_use");

export let api: Awaited<ReturnType<typeof fakeSupplierApi>>;
export let app: ReturnType<typeof createApp>;
let mcp: Server;

export const scriptedAsk = async (params: AskParams) => {
  asked.push(structuredClone(params));
  const next = script.shift();
  if (!next) throw new Error("the script is over");
  return next(params);
};
export const mcpAddress = () => `http://127.0.0.1:${(mcp.address() as AddressInfo).port}/mcp`;

export async function start() {
  api = await fakeSupplierApi();
  mcp = createMcpServer({ supplierApiUrl: api.url }).listen(0, "127.0.0.1");
  await new Promise((done) => mcp.once("listening", done));
  app = createApp({
    publicUrl: "http://localhost:4007",
    model: "claude-opus-5-6",
    ask: scriptedAsk,
    mcpUrl: mcpAddress(),
    supplierApiUrl: api.url,
    mediaApiUrl: api.url,
  });
}
export async function stop() {
  mcp.close();
  await api.close();
}
export async function reset() {
  asked.length = 0;
  script = [];
  api.seen.length = 0;
  api.override.clear();
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

const t = (s: string) => ({ en: s, ru: s, tj: s });
export const supplier = (name: string): Promise<Supplier> =>
  prisma.supplier.create({ data: { name, status: "verified", location: t("Khujand"), phones: [], languages: ["ru"] } });

/** A staff member's requests, made for the first supplier unless told otherwise. */
export async function staff(phone: string, suppliers: Supplier[], data: { role?: "admin" } = {}) {
  const user = await prisma.user.create({ data: { phone, ...data } });
  for (const s of suppliers) await prisma.staffMembership.create({ data: { userId: user.id, supplierId: s.id } });
  const { token } = await signAccessToken(user.id, user.tokenVersion);
  const as = (supplierId = suppliers[0]?.id) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...(supplierId && { "X-Supplier-Id": supplierId }) };
    return {
      get: (path: string) => request(app).get(`/v1${path}`).set(headers),
      put: (path: string, body: object) => request(app).put(`/v1${path}`).set(headers).send(body),
      post: (path: string, body: object = {}) => request(app).post(`/v1${path}`).set(headers).send(body),
      photo: (bytes: Buffer = JPEG) => request(app).post("/v1/files").set(headers).attach("file", bytes, "photo.jpg"),
    };
  };
  return { user, token, as, ...as() };
}
export type Staff = Awaited<ReturnType<typeof staff>>;

export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a photo")]);

export const message = (text: string, more: object = {}) => ({ text, fileIds: [], page: { screen: "products" }, locale: "ru", ...more });

/** The conversation once the assistant has stopped working on it. */
export async function settled(who: Pick<Staff, "get">, id: string) {
  for (let i = 0; i < 200; i++) {
    const { body } = await who.get(`/conversations/${id}`);
    if (!body.working) return body;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error("the assistant is still working");
}

/** Sends a message and waits for the answer. */
export async function say(who: Pick<Staff, "get" | "post">, conversationId: string, text: string, more: object = {}) {
  const sent = await who.post(`/conversations/${conversationId}/messages`, message(text, more));
  if (sent.status !== 201) throw new Error(`${sent.status} ${JSON.stringify(sent.body)}`);
  return settled(who, conversationId);
}

export const cement = {
  name: { en: "Cement M400", ru: "Цемент М400", tj: "Семент М400" },
  attributes: t(""),
  subgroupId: "cements",
  unitId: "bag",
  specs: { grade: "m400" },
  classNote: null,
  price: 72,
  priceSource: "typed",
  stock: 200,
  photoId: null,
};
