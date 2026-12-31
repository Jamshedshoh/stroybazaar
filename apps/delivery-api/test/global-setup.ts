import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { testDatabaseUrl, testDeliveryDatabaseUrl } from "./database-url";

export default function setup() {
  const migrate = (pkg: string, env: Record<string, string>) =>
    execSync("pnpm exec prisma migrate deploy", { cwd: resolve(import.meta.dirname, "../../../packages", pkg), env: { ...process.env, ...env }, stdio: "pipe" });
  migrate("db", { DATABASE_URL: testDatabaseUrl() });
  migrate("delivery-db", { DELIVERY_DATABASE_URL: testDeliveryDatabaseUrl() });
}
