/** A MongoDB database of this app's own for tests, so tests never touch dev data or other apps' tests. */
export function testMongoUrl(app: string) {
  if (process.env.TEST_MONGO_URL) return process.env.TEST_MONGO_URL;
  const url = new URL(process.env.MONGO_URL ?? "mongodb://127.0.0.1:27018/stroybazaar");
  url.pathname = `/stroybazaar_test_${app.replace(/-/g, "_")}`;
  return url.toString();
}
