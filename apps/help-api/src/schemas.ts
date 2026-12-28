import { z } from "@stroybazaar/server";
import { HELP_REQUEST_SOURCES, HELP_REQUEST_STATUSES, HELP_TEXT_MAX, HELP_TOPICS } from "@stroybazaar/shared";

export const HelpTopic = z.enum(HELP_TOPICS).openapi("HelpTopic", { description: "What the request is about." });
export type Topic = z.infer<typeof HelpTopic>;

export const HelpRequestStatus = z.enum(HELP_REQUEST_STATUSES).openapi("HelpRequestStatus", {
  description:
    "`new`: nobody answered yet; `open`: being handled; `waiting`: for the person; `closed`. The person writing turns `waiting` or `closed` into `open`.",
});

export const HelpRequestSource = z.enum(HELP_REQUEST_SOURCES).openapi("HelpRequestSource", {
  description: "Where the request came in. Replies go back the same way: the Telegram bot, or the thread plus a push to the app.",
});

const Text = z
  .string()
  .trim()
  .min(1, "Write a message")
  .max(HELP_TEXT_MAX, `At most ${HELP_TEXT_MAX} characters`)
  .openapi({ description: `Trimmed; 1 to ${HELP_TEXT_MAX} characters.` });

export const CreateHelpRequest = z
  .object({
    topic: HelpTopic,
    text: Text,
    orderId: z.string().min(1).optional().openapi({ description: "One of the person's own orders (for supplier staff: one of the supplier's)." }),
    source: z.enum(["website", "app"]),
  })
  .openapi("CreateHelpRequest");

export const AddHelpMessage = z.object({ text: Text }).openapi("AddHelpMessage");

export const RequestParams = z.object({ requestId: z.string().min(1) });

const HelpOrder = z
  .object({ id: z.string(), total: z.number(), createdAt: z.string() })
  .openapi("HelpOrder", { description: "The order the request is about." });

export const MyHelpRequest = z
  .object({
    id: z.string(),
    number: z.number().int().openapi({ description: "Shown as #12." }),
    topic: HelpTopic,
    status: HelpRequestStatus,
    source: HelpRequestSource,
    order: HelpOrder.nullable(),
    createdAt: z.string(),
    lastMessageAt: z.string(),
    unread: z.boolean().openapi({ description: "StroyBazaar replied since the request was last opened." }),
  })
  .openapi("MyHelpRequest");

export const MyHelpRequests = z.array(MyHelpRequest).openapi("MyHelpRequests");

export const PersonHelpMessage = z
  .object({
    id: z.string(),
    author: z.enum(["person", "admin"]).openapi({ description: "`admin`: StroyBazaar's reply. People never see which admin wrote it." }),
    text: z.string(),
    createdAt: z.string(),
  })
  .openapi("PersonHelpMessage");

export const MyHelpRequestThread = MyHelpRequest.extend({ messages: z.array(PersonHelpMessage) }).openapi("MyHelpRequestThread");
