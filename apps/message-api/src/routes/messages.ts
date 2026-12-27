import type { ApiRouter } from "@stroybazaar/server";
import type { Providers } from "../providers/types";
import * as S from "../schemas";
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
      "Errors: `COUNTRY_NOT_SERVED` (422) for an SMS to a number no provider reaches; `NO_DEVICES` (422) for a push to an account with no current phone; `NOT_SENT` (502) when every send failed, with `details.retriable` and `details.maybeSent` (the last attempt timed out or lost its connection, so the message may still arrive).",
    ].join("\n"),
    access: "public",
    headers: S.ServiceKeyHeaders,
    body: S.SendMessageRequest,
    response: { status: 201, description: "Sent (or, for a push to several phones, sent to at least one).", schema: S.SendMessageResult },
    errors: [401, 502],
    handler: async ({ req, body }) => ({ messages: await sendMessage(body, callerFor(req, deps.serviceKeys), deps.providers) }),
  });
}
