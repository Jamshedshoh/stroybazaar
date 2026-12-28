import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prisma } from "@stroybazaar/db";
import { COUNTRIES, COUNTRY_IDS, countryById, examplePhone } from "@stroybazaar/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./helpers";

const MIGRATION = resolve(import.meta.dirname, "../../../packages/db/prisma/migrations/20261228150000_sign_in_countries/migration.sql");

/** The migration's fill: the statements between `-- fill:begin` and `-- fill:end`, run as deploy ran them. */
async function runFill() {
  const sql = readFileSync(MIGRATION, "utf8");
  const block = sql.slice(sql.indexOf("-- fill:begin"), sql.indexOf("-- fill:end"));
  const statements = block
    .split(/;\s*$/m)
    .map((s) => s.split(/\r?\n/).filter((line) => !line.trim().startsWith("--")).join("\n").trim())
    .filter(Boolean);
  for (const statement of statements) await prisma.$executeRawUnsafe(statement);
}

const users = (...phones: string[]) => prisma.user.createMany({ data: phones.map((phone) => ({ phone })) });
const example = (id: (typeof COUNTRY_IDS)[number]) => examplePhone(countryById(id));

beforeEach(resetDatabase);

describe("the sign-in countries migration", () => {
  it("the migration turns on Tajikistan and the countries of existing accounts", async () => {
    await users("+992925550101", example("uz"), example("kz"), example("ru"), example("ca"), "+12125550101", "+99812345");
    await runFill();
    const row = await prisma.authSettings.findUniqueOrThrow({ where: { id: 1 } });
    expect(row).toMatchObject({ countries: ["ca", "kz", "ru", "tj", "uz"], signUpCode: true, signInCode: false });
  });

  it("with only Tajik accounts, nothing is written", async () => {
    await users("+992925550101", "+992900000001");
    await runFill();
    expect(await prisma.authSettings.count()).toBe(0);
  });

  it("the fill keeps the saved switches", async () => {
    await prisma.authSettings.create({ data: { id: 1, signUpCode: false, signInCode: true } });
    await users(example("uz"));
    await runFill();
    expect(await prisma.authSettings.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({
      countries: ["tj", "uz"],
      signUpCode: false,
      signInCode: true,
    });
  });

  it("the fill knows every country in the table", async () => {
    await users(...COUNTRIES.map(examplePhone));
    await runFill();
    expect((await prisma.authSettings.findUniqueOrThrow({ where: { id: 1 } })).countries).toEqual([...COUNTRY_IDS].sort());
  });
});
