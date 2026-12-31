// Production's compose file lists message-api's settings one by one (no env_file): a setting config.ts reads but the
// list leaves out never reaches message-api, whatever deploy/stroybazaar/.env says.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

/** The settings config.ts reads by name. */
function settingsRead(): string[] {
  const config = source("../src/config.ts");
  const names = [...config.matchAll(/(?:read|choice)\(env, "([A-Z0-9_]+)"\)|env(?:\.|\[")([A-Z][A-Z0-9_]+)/g)].map((m) => m[1] ?? m[2]!);
  return [...new Set(names)];
}

/** The `environment:` names of message-api in deploy/stroybazaar/compose.prod.yaml. */
function productionSettings(): Set<string> {
  const compose = source("../../../deploy/stroybazaar/compose.prod.yaml");
  const start = compose.indexOf("\n  message-api:");
  const end = compose.indexOf("\n  help-api:", start);
  return new Set([...compose.slice(start, end).matchAll(/^\s{6}([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]!));
}

// Only for development and tests: a stand-in for Telegram's API.
const DEVELOPMENT_ONLY = new Set(["TELEGRAM_API_URL"]);

describe("production settings", () => {
  it("passes message-api every setting it reads", () => {
    const passed = productionSettings();
    const missing = settingsRead().filter((name) => !DEVELOPMENT_ONLY.has(name) && !passed.has(name));
    expect(missing).toEqual([]);
  });
});

describe("production secrets", () => {
  it.each(["stroybazaar", "stroyporter"])("%s refuses to start without them, instead of starting with empty ones", (application) => {
    const compose = source(`../../../deploy/${application}/compose.prod.yaml`);
    const optional = [...compose.matchAll(/\$\{(\w*POSTGRES_PASSWORD|JWT_SECRET)(?!:\?)[^}]*\}/g)].map((m) => m[0]);
    expect(optional).toEqual([]);
  });
});
