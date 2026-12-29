import { describe, expect, it } from "vitest";
import { costUsd } from "../src/cost";

const M = 1_000_000;
const usage = (input: number, output = 0, read = 0, write = 0) => ({
  input_tokens: input, output_tokens: output, cache_read_input_tokens: read, cache_creation_input_tokens: write,
});

describe("costUsd", () => {
  it("prices each model's tokens", () => {
    expect(costUsd("claude-opus-5-6", usage(M, M))).toBeCloseTo(24);
    expect(costUsd("claude-opus-5-6", usage(0, 0, M, M))).toBeCloseTo(5.2);
    expect(costUsd("claude-sonnet-5-6", usage(M, M, M, M))).toBeCloseTo(14.6);
    expect(costUsd("claude-haiku-5-5", usage(10_000, 10_000))).toBeCloseTo(0.006);
  });

  it("charges Haiku more past 100,000 tokens of prompt, cached ones included", () => {
    expect(costUsd("claude-haiku-5-5", usage(100_000))).toBeCloseTo(0.01);
    expect(costUsd("claude-haiku-5-5", usage(100_000, 0, 100_000))).toBeCloseTo(0.055);
  });

  it("charges a model it doesn't know at the highest price", () => {
    expect(costUsd("claude-next", usage(M, M))).toBeCloseTo(60);
  });

  it("adds up every attempt when another model took over, at its own price", () => {
    const attempts = {
      ...usage(M),
      iterations: [
        { type: "message" as const, model: "claude-opus-5-6", ...usage(M) },
        { type: "fallback_message" as const, model: "claude-opus-4-8", ...usage(M) },
      ],
    };
    expect(costUsd("claude-opus-4-8", attempts)).toBeCloseTo(9);
  });
});
