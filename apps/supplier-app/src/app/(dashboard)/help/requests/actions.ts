"use server";

import { ApiRequestError, unwrap } from "@stroybazaar/api-client";
import { HELP_TOPICS, type HelpTopic } from "@stroybazaar/shared";
import type { HelpFormState } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { helpApi, SupplierSwitchedError } from "@/lib/api";
import { text } from "@/lib/form";
import { getI18n } from "@/lib/i18n";

async function problem(error: unknown): Promise<HelpFormState> {
  const { t } = await getI18n();
  if (error instanceof SupplierSwitchedError) return { error: t("common.supplierSwitched") };
  if (error instanceof ApiRequestError) {
    if (error.code === "TOO_MANY_REQUESTS") return { error: t("requests.limit") };
    if (error.status < 500) return { error: error.message };
  }
  console.error(error);
  return { error: t("common.error") };
}

/** Opens a request for the supplier the form was shown for, and goes to it. */
export async function createRequest(_prev: HelpFormState, form: FormData): Promise<HelpFormState> {
  const topic = text(form, "topic");
  const orderId = text(form, "orderId");
  let id: string;
  try {
    const request = await unwrap(
      (await helpApi(text(form, "supplierId"))).POST("/supplier/requests", {
        body: {
          topic: (HELP_TOPICS as readonly string[]).includes(topic) ? (topic as HelpTopic) : "other",
          text: text(form, "text"),
          ...(orderId && { orderId }),
          source: "website",
        },
      }),
    );
    id = request.id;
  } catch (error) {
    return problem(error);
  }
  revalidatePath("/help");
  redirect(`/help/requests/${id}`);
}

/** Adds a staff member's message to one of the supplier's requests. */
export async function addMessage(_prev: HelpFormState, form: FormData): Promise<HelpFormState> {
  const requestId = text(form, "requestId");
  try {
    await unwrap(
      (await helpApi(text(form, "supplierId"))).POST("/supplier/requests/{requestId}/messages", {
        params: { path: { requestId } },
        body: { text: text(form, "text") },
      }),
    );
  } catch (error) {
    return problem(error);
  }
  revalidatePath(`/help/requests/${requestId}`);
  return { ok: true };
}
