import Anthropic from "@anthropic-ai/sdk";

export type AskParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type Answer = Anthropic.Beta.BetaMessage;
/** One request to Claude. Tests put a script in its place. */
export type Ask = (params: AskParams) => Promise<Answer>;

/** What admins can choose from, cheapest first. Each needs its price in cost.ts. */
export const ASSISTANT_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"] as const;
export type AssistantModel = (typeof ASSISTANT_MODELS)[number];
/** Until an admin chooses another: the cheapest (owner, 2026-12-29). */
export const DEFAULT_MODEL: AssistantModel = "claude-haiku-5-5";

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

/**
 * Claude ties its earlier thinking to the instructions and tools it had then, and refuses it when a newer version of
 * ours has changed them. Sending the same again can't work.
 */
export const isOldThinking = (error: unknown) => error instanceof Anthropic.BadRequestError && /bound to a different conversation/i.test(error.message);

/** The same request, letting Claude leave that thinking out. */
export const withoutOldThinking = (params: AskParams): AskParams => ({
  ...params,
  thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
  betas: [...(params.betas ?? []), "thinking-binding-controls-2026-08-01"],
});

/** What went wrong, for the log: never what was said. */
export function describeError(error: unknown): string {
  if (error instanceof Anthropic.APIError) {
    const what = `${error.constructor.name} ${error.status ?? ""} ${error.requestID ?? ""}`.trim();
    return /credit balance is too low/i.test(error.message) ? `${what}: the Anthropic account is out of credit` : what;
  }
  return error instanceof Error ? error.name : "error";
}
