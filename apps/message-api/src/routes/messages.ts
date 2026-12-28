import type { ApiRouter } from "@stroybazaar/server";
import type { Providers } from "../providers/types";
import * as S from "../schemas";
import { checkProviderCode } from "../code-check";
import { sendMessage } from "../send";
import { callerFor } from "../service-key";

export function registerMessageRoutes(api: ApiRouter, deps: { providers: Providers; serviceKeys: Map<string, string> }) {
  api.route({
    method: "post",
    path: "/messages",
    tags: ["Messages"],
    summary: "Send a message",
    description: [
      "For StroyBazaar's services, with their own key in `X-Service-Key`. One channel and one recipient: an SMS to a phone, an email to an address, or a push to every current phone of an account.",
      "",
      "Answers once the provider has: one entry per send (a push to several phones has one per phone, and some may have failed). A failure that may pass on a second try is retried once with the same message id.",
      "",
      "An SMS marked `oneTimeCode` (it carries a one-time code) goes through Twilio Verify when Twilio sends to that number and `TWILIO_VERIFY_SERVICE_SID` is set: Twilio makes, sends and checks its own code instead of sending `text`, and the entry says `providerCode: true`. Check what the person types with `POST /messages/{id}/code-check`.",
      "",
      "Errors: `COUNTRY_NOT_SERVED` (422) for an SMS to a number no provider reaches; `NO_DEVICES` (422) for a push to an account with no current phone; `NOT_SENT` (502) when every send failed, with `details.retriable` and `details.maybeSent` (the last attempt timed out or lost its connection, so the message may still arrive).",
    ].join("\n"),
    access: "public",
    headers: S.ServiceKeyHeaders,
    body: S.SendMessageRequest,
    response: { status: 201, description: "Sent (or, for a push to several phones, sent to at least one).", schema: S.SendMessageResult },
    errors: [401, 502],
    handler: async ({ req, body }) => ({ messages: await sendMessage(body, callerFor(req, deps.serviceKeys), deps.providers) }),
  });

  api.route({
    method: "post",
    path: "/messages/{id}/code-check",
    tags: ["Messages"],
    summary: "Check a code the provider sent",
    description: [
      "For a message whose entry said `providerCode: true` (Twilio Verify made and sent the code): whether the code the person typed is that code. Only the service that sent the message can check it.",
      "",
      "Twilio is asked with the settings it has now, whatever SMS provider admins have switched to since the code went out. `approved: false` for a wrong code, and for one that expired, was already used or ran out of tries.",
      "",
      "Errors: `MESSAGE_NOT_FOUND` (404) for a message that isn't the caller's provider code; `CHECK_FAILED` (502) when the provider couldn't answer or is no longer set up — not a wrong code, so the caller shouldn't count it as one.",
    ].join("\n"),
    access: "public",
    headers: S.ServiceKeyHeaders,
    params: S.MessageParams,
    body: S.CodeCheckRequest,
    response: { status: 200, description: "Checked.", schema: S.CodeCheckResult },
    errors: [401, 404, 422, 502],
    handler: async ({ req, params, body }) => checkProviderCode(params.id, body.code, callerFor(req, deps.serviceKeys), deps.providers),
  });
}
