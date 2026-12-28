"use server";

import { ApiRequestError, unwrap } from "@stroybazaar/api-client";
import { HELP_TOPICS, requestListStamp, requestStamp, type HelpTopic, type RefreshCheck } from "@stroybazaar/shared";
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

/**
 * The current stamp of the supplier's requests, for My requests' Refresh check; reads only. Fails, leaving the page as
 * it is, when the person now acts for another supplier.
 */
export async function checkMyRequests(supplierId: string): Promise<RefreshCheck> {
  try {
    return { stamp: requestListStamp(await unwrap((await helpApi(supplierId)).GET("/supplier/requests"))) };
  } catch {
    return { failed: true };
  }
}

/** The current stamp of one of the supplier's requests, for its Refresh check. Like opening the page, it marks replies read. */
export async function checkMyRequest(supplierId: string, requestId: string): Promise<RefreshCheck> {
  try {
    const client = await helpApi(supplierId);
    return { stamp: requestStamp(await unwrap(client.GET("/supplier/requests/{requestId}", { params: { path: { requestId } } }))) };
  } catch {
    return { failed: true };
  }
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
