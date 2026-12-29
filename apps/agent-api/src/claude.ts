import Anthropic from "@anthropic-ai/sdk";

export type AskParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type Answer = Anthropic.Beta.BetaMessage;
/** One request to Claude. Tests put a script in its place. */
export type Ask = (params: AskParams) => Promise<Answer>;

/** The cheapest (owner, 2026-12-29). ASSISTANT_MODEL changes it: claude-sonnet-5-6 or claude-opus-5-6 are more careful. */
export const DEFAULT_MODEL = "claude-haiku-5-5";

/** From ANTHROPIC_API_KEY; null without one, and the assistant says it isn't set up. */
export function readAsk(): Ask | null {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 2 });
  return (params) => client.beta.messages.create(params);
}

/** The settings of every request; the history and tools are added to them. */
export function requestSettings(model: string) {
  return {
    model,
    max_tokens: 16_000,
    output_config: { effort: "medium" as const },
    cache_control: { type: "ephemeral" as const },
    // When a safety check declines a request, another model answers it. Haiku has no such stand-in.
    ...(model.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }),
  };
}

/** What went wrong, for the log: never what was said. */
export function describeError(error: unknown): string {
  if (error instanceof Anthropic.APIError) {
    const what = `${error.constructor.name} ${error.status ?? ""} ${error.requestID ?? ""}`.trim();
    return /credit balance is too low/i.test(error.message) ? `${what}: the Anthropic account is out of credit` : what;
  }
  return error instanceof Error ? error.name : "error";
}
