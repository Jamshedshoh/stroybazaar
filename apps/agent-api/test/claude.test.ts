import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { describeError } from "../src/claude";

const refusal = (message: string) =>
  Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message } }, undefined, new Headers({ "request-id": "req_1" }));

it("says in the log when the account is out of credit", () => {
  expect(describeError(refusal("Your credit balance is too low to access the Anthropic API."))).toBe("BadRequestError 400 req_1: the Anthropic account is out of credit");
});

it("never logs the rest of what Claude's API says: it may quote the chat", () => {
  expect(describeError(refusal("messages.0: secret words"))).toBe("BadRequestError 400 req_1");
});
