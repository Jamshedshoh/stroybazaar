/**
 * Where the delivery database is: DELIVERY_DATABASE_URL, or, in development, a database called `stroyporter` on the
 * same Postgres as DATABASE_URL.
 */
export function deliveryDatabaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  if (env.DELIVERY_DATABASE_URL) return env.DELIVERY_DATABASE_URL;
  if (env.NODE_ENV === "production") throw new Error("DELIVERY_DATABASE_URL must be set in production");
  if (!env.DATABASE_URL) return undefined;
  const url = new URL(env.DATABASE_URL);
  url.pathname = "/stroyporter";
  return url.href;
}
