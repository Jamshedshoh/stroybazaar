// Runs the Prisma CLI on the delivery database: reads the root .env and works out DELIVERY_DATABASE_URL as the apps do.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { deliveryDatabaseUrl } from "./url";

const root = resolve(import.meta.dirname, "../../..");
if (existsSync(resolve(root, ".env"))) process.loadEnvFile(resolve(root, ".env"));
const url = deliveryDatabaseUrl();
if (!url) throw new Error("Set DELIVERY_DATABASE_URL or DATABASE_URL");
// One command line: Windows starts npx through its shell. The arguments are this package's own scripts'.
const { status } = spawnSync(`npx prisma ${process.argv.slice(2).join(" ")}`, {
  cwd: resolve(import.meta.dirname, ".."), env: { ...process.env, DELIVERY_DATABASE_URL: url }, stdio: "inherit", shell: true,
});
process.exit(status ?? 1);
