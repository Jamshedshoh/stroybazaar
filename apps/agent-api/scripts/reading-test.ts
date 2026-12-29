// How well Claude reads suppliers' photos. Spends real money: see README.md in this folder.
import { readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { prisma } from "@stroybazaar/db";
import { createApp as createMcpServer } from "@stroybazaar/mcp-server/app";
import { signAccessToken } from "@stroybazaar/server";
import sharp from "sharp";
import { readAsk } from "../src/claude";
import { readRows, runReadingTest, summarize, type Result } from "./reading";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    models: { type: "string", default: "claude-opus-5-6,claude-sonnet-5-6,claude-haiku-5-5" },
    "max-usd": { type: "string", default: "5" },
    supplier: { type: "string" },
  },
});

async function main() {
  const folder = positionals[0] && resolve(process.env.INIT_CWD ?? ".", positionals[0]);
  if (!folder) throw new Error("Give the folder with the photos and expected.csv");
  if (!["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL ?? "").hostname)) throw new Error("Only against a local database");
  const ask = readAsk();
  if (!ask) throw new Error("ANTHROPIC_API_KEY is not set in .env");
  const maxUsd = Number(values["max-usd"]);
  if (!(maxUsd > 0)) throw new Error("--max-usd must be a number above 0");
  const supplierApiUrl = process.env.SUPPLIER_API_URL ?? "http://localhost:4002/v1";
  await fetch(supplierApiUrl.replace(/\/v1$/, "/health")).catch(() => { throw new Error("supplier-api isn't running: pnpm --filter @stroybazaar/supplier-api dev"); });

  const samples = await Promise.all(
    readRows(readFileSync(join(folder, "expected.csv"), "utf8")).map(async (row) => ({
      row,
      // As the apps send them.
      photo: row.file ? await sharp(join(folder, row.file)).rotate().resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer() : null,
    })),
  );
  const member = await prisma.staffMembership.findFirst({ where: { supplierId: values.supplier }, include: { user: true }, orderBy: { createdAt: "asc" } });
  if (!member) throw new Error("The local database has no supplier staff");
  const { token } = await signAccessToken(member.userId, member.user.tokenVersion);

  const mcp = createMcpServer({ supplierApiUrl }).listen(0, "127.0.0.1");
  await new Promise((done) => mcp.once("listening", done));
  try {
    const models = values.models.split(",").map((model) => model.trim());
    console.log(`${samples.length} samples, ${models.length} models, at most $${maxUsd}`);
    const results = await runReadingTest({
      samples, models, ask, maxUsd, atOnce: 4,
      mcpUrl: `http://127.0.0.1:${(mcp.address() as AddressInfo).port}/mcp`,
      caller: { token, supplierId: member.supplierId },
      userId: member.userId,
      onResult: (r) => console.log(`${r.model}  ${r.row.file || r.row.note.slice(0, 30)}  ${r.skipped ? "skipped: out of money" : (r.failure ?? `price ${r.verdict.price}, name ${r.verdict.name ? "right" : "wrong"}`)}`),
    });
    console.table(summarize(results).map((s) => ({ ...s, usdEach: s.usdEach.toFixed(4), secondsEach: s.secondsEach.toFixed(1) })));
    console.log(`Spent $${results.reduce((sum, r) => sum + r.usd, 0).toFixed(2)}`);
    const file = join(folder, "results.csv");
    writeFileSync(file, `\ufeff${toCsv(results)}`);
    console.log(`Every answer is in ${file}: read the names yourself, the count only looks for the expected words`);
  } finally {
    mcp.close();
  }
}

function toCsv(results: Result[]) {
  const line = (cells: unknown[]) => cells.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(";");
  return [
    line(["model", "file", "expected", "name ru", "name tj", "expected price", "price", "unit", "subgroup", "said", "failure", "usd", "seconds"]),
    ...results.map((r) =>
      line([r.model, r.row.file, r.row.name, r.card?.draft.name.ru, r.card?.draft.name.tj, r.row.price, r.card?.draft.price, r.card?.unit?.ru, r.card?.path.map((p) => p.ru).join(" > "), r.said, r.skipped ? "skipped" : r.failure, r.usd.toFixed(4), r.seconds.toFixed(1)]),
    ),
  ].join("\r\n");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
