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

// Admins

export const HelpAudience = z.enum(["buyer", "supplier"]).openapi("HelpRequestAudience");

export const AdminRequestQuery = z.object({
  group: z
    .enum(["needs_answer", "waiting", "closed", "all"])
    .default("needs_answer")
    .openapi({ description: "`needs_answer`: new and open requests." }),
  audience: HelpAudience.optional(),
  source: HelpRequestSource.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const AdminRef = z.object({ id: z.string(), name: z.string().nullable() }).openapi("HelpAdminRef");

export const AdminHelpRequestItem = z
  .object({
    id: z.string(),
    number: z.number().int(),
    audience: HelpAudience,
    topic: HelpTopic,
    status: HelpRequestStatus,
    source: HelpRequestSource,
    person: z
      .object({
        name: z.string().nullable(),
        phone: z.string().nullable().openapi({ description: "Masked: +992 ••• 0101." }),
        telegram: z.object({ name: z.string(), username: z.string().nullable() }).nullable(),
      })
      .openapi("HelpPersonSummary"),
    assignee: AdminRef.nullable(),
    createdAt: z.string(),
    lastMessageAt: z.string(),
  })
  .openapi("AdminHelpRequestItem");

const StatusCounts = z
  .object({ new: z.number().int(), open: z.number().int(), waiting: z.number().int(), closed: z.number().int() })
  .openapi("HelpStatusCounts");

export const AdminHelpRequestList = z
  .object({
    items: z.array(AdminHelpRequestItem),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
    // Per status, with the audience and source filters applied.
    counts: StatusCounts,
  })
  .openapi("AdminHelpRequestList");

export const AdminHelpMessage = z
  .object({
    id: z.string(),
    author: z.enum(["person", "admin"]),
    authorName: z.string().nullable(),
    text: z.string(),
    createdAt: z.string(),
    deliveryError: z.string().nullable().openapi({ description: "Why an admin's reply didn't reach the person's Telegram." }),
  })
  .openapi("AdminHelpMessage");

export const AdminHelpRequest = z
  .object({
    id: z.string(),
    number: z.number().int(),
    audience: HelpAudience,
    topic: HelpTopic,
    status: HelpRequestStatus,
    source: HelpRequestSource,
    createdAt: z.string(),
    lastMessageAt: z.string(),
    assignee: AdminRef.nullable(),
    account: z
      .object({
        id: z.string(),
        name: z.string().nullable(),
        phone: z.string(),
        suppliers: z.array(z.object({ id: z.string(), name: z.string() })),
      })
      .nullable()
      .openapi({ description: "The person's account, when known." }),
    telegram: z
      .object({ name: z.string(), username: z.string().nullable(), phone: z.string().nullable(), blocked: z.boolean() })
      .nullable()
      .openapi({ description: "The Telegram chat, for requests from the bot." }),
    supplier: z.object({ id: z.string(), name: z.string() }).nullable().openapi({ description: "The supplier a staff member wrote for." }),
    order: z
      .object({ id: z.string(), status: z.string(), total: z.number(), supplierName: z.string(), createdAt: z.string() })
      .nullable(),
    messages: z.array(AdminHelpMessage),
  })
  .openapi("AdminHelpRequest");

export const AdminReply = z
  .object({
    text: Text,
    // Not the registered HelpRequestStatus: a default on it would change the shared component.
    status: z
      .enum(HELP_REQUEST_STATUSES)
      .default("waiting")
      .openapi({ description: "The status after the reply; `waiting` (for the person) by default." }),
  })
  .openapi("AdminHelpReply");

export const UpdateHelpRequest = z
  .object({
    status: HelpRequestStatus.optional(),
    assigneeId: z.string().min(1).nullable().optional().openapi({ description: "An admin's id; null unassigns." }),
  })
  .openapi("UpdateHelpRequest");

export const HelpAssignees = z
  .array(z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }))
  .openapi("HelpAssignees");
