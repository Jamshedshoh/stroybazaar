import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { ASSISTANT_MODELS, DEFAULT_MODEL, describeError, requestSettings } from "../src/claude";
import { replyLanguage } from "../src/prompt";

const refusal = (message: string) =>
  Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message } }, undefined, new Headers({ "request-id": "req_1" }));

it("says in the log when the account is out of credit", () => {
  expect(describeError(refusal("Your credit balance is too low to access the Anthropic API."))).toBe("BadRequestError 400 req_1: the Anthropic account is out of credit");
});

it("never logs the rest of what Claude's API says: it may quote the chat", () => {
  expect(describeError(refusal("messages.0: secret words"))).toBe("BadRequestError 400 req_1");
});

it("uses the cheapest model, without the stand-in Haiku doesn't have", () => {
  expect(DEFAULT_MODEL).toBe("claude-haiku-5-5");
  expect(ASSISTANT_MODELS).toContain(DEFAULT_MODEL);
  expect(requestSettings(DEFAULT_MODEL)).not.toHaveProperty("fallbacks");
  expect(requestSettings("claude-sonnet-5-6")).toHaveProperty("fallbacks", "default");
});

it.each([
  ["тахта 50х150, 2800 сомонӣ", [], "ru", "Tajik"],
  ["Ҳа", [], "en", "Tajik"],
  ["Цемент М400, 72 сомони", [], "ru", "Russian"],
  ["семент 72 сомони", [], "tj", "Tajik"],
  ["please add this cement", [], "ru", "English"],
  // A brand or a size says nothing about the language.
  ["PVC 110", [], "ru", "Russian"],
  ["72", [], "en", "English"],
  ["", [], "tj", "Tajik"],
  // A short answer goes on in the chat's language.
  ["72", ["цемент М400"], "en", "Russian"],
  ["200 халта", ["Сементи М400 дорам, нархаш 72 сомонӣ"], "ru", "Tajik"],
  ["72", ["Ҳа", "200 халта"], "ru", "Tajik"],
  ["теперь добавьте песок, мытый", ["Ҳа"], "ru", "Russian"],
] as const)("answers «%s» after %j (app in %s) in %s", (text, earlier, locale, language) => expect(replyLanguage([...earlier, text], locale)).toBe(language));
