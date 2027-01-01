import { z } from "@stroybazaar/server";
import { CITIES } from "@stroybazaar/shared";
import { ASSISTANT_MODELS } from "./claude";

const Text3 = z.object({ en: z.string().max(200), ru: z.string().max(200), tj: z.string().max(200) }).openapi("LocalizedText");
const ShortId = z.string().min(1).max(100);

export const ProductDraft = z
  .object({
    name: Text3,
    attributes: Text3,
    subgroupId: ShortId.nullable(),
    unitId: ShortId.nullable(),
    specs: z.record(z.string(), z.unknown()),
    classNote: z.string().max(200).nullable(),
    price: z.number().positive().nullable().openapi({ description: "Somoni for one unit. Never guessed: null until the supplier gives it." }),
    priceSource: z.enum(["typed", "photo"]).nullable().openapi({ description: "`photo`: read from a photo, for the supplier to check." }),
    stock: z.number().int().min(0).nullable(),
    photoId: ShortId.nullable().openapi({ description: "The chat photo to use as the product's picture." }),
  })
  .openapi("ProductDraft");

const Needs = z.array(z.string()).openapi({
  description: "What is still missing: `name`, `subgroup`, `unit`, `classNote`, `price`, `stock` or `spec:<label>`.",
});

export const ProductCard = z
  .object({
    kind: z.literal("product"),
    draft: ProductDraft,
    path: z.array(Text3),
    unit: Text3.nullable(),
    needs: Needs,
    similar: z.array(z.object({ id: z.string(), name: Text3 })).openapi({ description: "The supplier's own products that look the same." }),
  })
  .openapi("ProductCard");

export const OrderMoveCard = z
  .object({
    kind: z.literal("order_move"),
    orderId: z.string(),
    from: z.string(),
    to: z.enum(["confirmed", "out_for_delivery", "delivered"]),
    total: z.number(),
    city: z.enum(CITIES),
    address: z.string(),
    pickup: z.literal(true).optional().openapi({ description: "The buyer picks it up at `address`." }),
    lines: z.array(z.object({ name: Text3, quantity: z.number(), unit: Text3 })),
  })
  .openapi("OrderMoveCard");

export const CardStatus = z.enum(["open", "saving", "done", "failed", "unknown", "replaced"]).openapi("AssistantCardStatus", {
  description:
    "`open`: waiting for a tap; `failed`: can be tapped again; `unknown`: cut off while saving, so it may have been saved; `replaced`: a newer card took its place.",
});

export const Card = z
  .object({
    id: z.string(),
    afterMessageId: z.string().openapi({ description: "The message the card is shown under." }),
    card: z.discriminatedUnion("kind", [ProductCard, OrderMoveCard]),
    status: CardStatus,
    resultId: z.string().nullable().openapi({ description: "The product or order it became." }),
    error: z.string().nullable().openapi({ description: "Why it couldn't be saved: a code." }),
  })
  .openapi("AssistantCard");

export const Conversation = z
  .object({
    id: z.string(),
    working: z.boolean().openapi({ description: "The assistant is answering: ask again in a second." }),
    failure: z.enum(["error", "daily_limit", "monthly_limit"]).nullable().openapi({ description: "Why the last message got no answer." }),
    messages: z.array(
      z.object({ id: z.string(), from: z.enum(["you", "assistant"]), text: z.string(), fileIds: z.array(z.string()), createdAt: z.string() }).openapi("AssistantMessage"),
    ),
    cards: z.array(Card),
  })
  .openapi("AssistantConversation");

export const TEXT_MAX = 2000;
export const PHOTOS_MAX = 5;

export const SendMessage = z
  .object({
    id: z
      .string()
      .regex(/^[\w-]{16,64}$/)
      .optional()
      .openapi({ description: "Made up by the app, new for every message. A message sent again with the same id, because its answer was lost, is added once." }),
    text: z.string().trim().max(TEXT_MAX),
    fileIds: z.array(ShortId).max(PHOTOS_MAX).default([]).transform((ids) => [...new Set(ids)]),
    page: z
      .object({
        screen: z.enum(["products", "product", "orders", "order", "other"]),
        // Shown to Claude as the app's own words, so it can only be an id.
        id: z.string().regex(/^[\w-]{1,100}$/).optional(),
      })
      .openapi({ description: "What the supplier has open beside the chat." }),
    locale: z.enum(["en", "ru", "tj"]),
  })
  .refine((body) => body.text || body.fileIds.length, "Write something or add a photo")
  .openapi("SendAssistantMessage");

const AssistantPremium = z
  .object({
    state: z.enum(["trial_ready", "trial", "pass", "none"]).openapi({
      description: "`trial_ready`: the free days start with the first message; `none`: they are over, and a pass is needed (payment-api).",
    }),
    hasPass: z.boolean().openapi({ description: "A pass is on now, or follows the free days." }),
    endsAt: z.string().nullable(),
    price: z.number().openapi({ description: "Somoni for 30 days." }),
    limitReached: z.boolean().openapi({ description: "Everything a pass holds is used up until its days are over." }),
  })
  .openapi("AssistantPremium");

export const Availability = z
  .object({
    available: z.boolean(),
    reason: z.enum(["off", "not_set_up", "daily_limit", "monthly_limit", "user_limit"]).nullable(),
    premium: AssistantPremium.optional().openapi({ description: "Left out while the assistant is free for everyone." }),
  })
  .openapi("AssistantAvailability");

export const ConversationParams = z.object({ conversationId: ShortId });
export const FileParams = z.object({ fileId: ShortId });
export const CardParams = z.object({ cardId: ShortId });
export const FileRef = z.object({ id: z.string() }).openapi("AssistantFile");

const Usd = z.number().min(0).max(1000);

export const UpdateSettings = z
  .object({
    enabled: z.boolean(),
    model: z.enum(ASSISTANT_MODELS).openapi({ description: "The Claude model that answers." }),
    dailyUsd: Usd.openapi({ description: "US dollars one supplier may use a day, in Tajikistan's time." }),
    monthlyUsd: Usd.openapi({ description: "US dollars all suppliers together may use a calendar month." }),
    userDailyTokens: z.int().min(1).max(10_000_000).openapi({
      description: "New tokens one person may use a day, in Tajikistan's time, at all their suppliers together: sent, stored for the chat and answered. What Claude reads again from its cache isn't counted.",
    }),
    userFreeze: z.boolean().openapi({ description: "Whether a person who used them up waits until the next day. Off: there is no limit for a person." }),
  })
  .openapi("UpdateAssistantSettings");

export const Settings = UpdateSettings.extend({
  setUp: z.boolean().openapi({ description: "Whether this server has an ANTHROPIC_API_KEY." }),
  monthUsd: z.number().openapi({ description: "Used this month by all suppliers." }),
  suppliersWithPass: z.number().int().openapi({ description: "Suppliers who paid for the assistant, or were given it, and still have days left." }),
  topSuppliers: z
    .array(z.object({ id: z.string(), name: z.string().nullable().openapi({ description: "Null for a deleted supplier." }), monthUsd: z.number() }))
    .openapi({ description: "The ten who used the most this month." }),
  updatedAt: z.iso.datetime().nullable(),
  updatedBy: z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }).nullable(),
}).openapi("AssistantSettings");
