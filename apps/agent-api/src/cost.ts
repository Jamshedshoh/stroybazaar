/** US dollars per million tokens (platform.claude.com/docs/en/about-claude/pricing, 2026-12-29). `write`: the 5-minute cache. */
type Price = { input: number; output: number; read: number; write: number };

const OPUS: Price = { input: 4, output: 20, read: 0.2, write: 5 };
const OPUS_4_8: Price = { input: 5, output: 25, read: 0.5, write: 6.25 };
const SONNET: Price = { input: 2, output: 10, read: 0.1, write: 2.5 };
const HAIKU: Price = { input: 0.1, output: 0.5, read: 0.01, write: 0.125 };
/** Haiku's price for a prompt of more than 100,000 tokens. */
const HAIKU_LONG: Price = { input: 0.5, output: 2.5, read: 0.05, write: 0.625 };
/** Nothing on the list costs more, so a model missing here never slips under the limits. */
const HIGHEST: Price = { input: 10, output: 50, read: 1, write: 12.5 };

const PRICES: Record<string, Price> = {
  "claude-opus-5-6": OPUS,
  "claude-opus-5-5": OPUS,
  "claude-opus-5": OPUS_4_8,
  "claude-opus-4-8": OPUS_4_8,
  "claude-sonnet-5-6": SONNET,
  "claude-sonnet-5-5": SONNET,
  "claude-sonnet-5": { ...SONNET, read: 0.2 },
};

type Tokens = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};
type Attempt = Tokens & { type: string; model?: string | null };
export type Usage = Tokens & { iterations?: readonly unknown[] | null };

function price(model: string, promptTokens: number): Price {
  if (model === "claude-haiku-5-5") return promptTokens > 100_000 ? HAIKU_LONG : HAIKU;
  return PRICES[model] ?? HIGHEST;
}

function one(model: string, tokens: Tokens): number {
  const read = tokens.cache_read_input_tokens ?? 0;
  const write = tokens.cache_creation_input_tokens ?? 0;
  const p = price(model, tokens.input_tokens + read + write);
  return (tokens.input_tokens * p.input + tokens.output_tokens * p.output + read * p.read + write * p.write) / 1_000_000;
}

/** What a response cost. When another model took over after a refusal, `iterations` lists every attempt. */
export function costUsd(model: string, usage: Usage): number {
  const attempts = (usage.iterations ?? []) as Attempt[];
  if (!attempts.length) return one(model, usage);
  return attempts.reduce((sum, attempt) => sum + one(attempt.model ?? model, attempt), 0);
}
