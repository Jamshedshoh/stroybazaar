"use server";

import { ApiRequestError, unwrap } from "@stroybazaar/api-client";
import { HELP_TOPICS, requestListStamp, requestStamp, type HelpTopic, type RefreshCheck } from "@stroybazaar/shared";
import type { HelpFormState } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { helpApi } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

async function problem(error: unknown): Promise<HelpFormState> {
  const { t } = await getI18n();
  if (error instanceof ApiRequestError) {
    if (error.code === "TOO_MANY_REQUESTS") return { error: t("requests.limit") };
    if (error.status < 500) return { error: error.message };
  }
  console.error(error);
  return { error: t("common.error") };
}

/** The current stamp of My requests, for its Refresh check; reads only. */
export async function checkMyRequests(): Promise<RefreshCheck> {
  try {
    return { stamp: requestListStamp(await unwrap((await helpApi()).GET("/requests"))) };
  } catch {
    return { failed: true };
  }
}

/** The current stamp of a request page, for its Refresh check. Like opening the page, it marks replies read. */
export async function checkMyRequest(requestId: string): Promise<RefreshCheck> {
  try {
    return { stamp: requestStamp(await unwrap((await helpApi()).GET("/requests/{requestId}", { params: { path: { requestId } } }))) };
  } catch {
    return { failed: true };
  }
}

/** Opens a request from the website and goes to it. */
export async function createRequest(_prev: HelpFormState, form: FormData): Promise<HelpFormState> {
  const topic = field(form, "topic");
  const orderId = field(form, "orderId");
  let id: string;
  try {
    const request = await unwrap(
      (await helpApi()).POST("/requests", {
        body: {
          topic: (HELP_TOPICS as readonly string[]).includes(topic) ? (topic as HelpTopic) : "other",
          text: field(form, "text"),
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

/** Adds the buyer's message to their request. */
export async function addMessage(_prev: HelpFormState, form: FormData): Promise<HelpFormState> {
  const requestId = field(form, "requestId");
  try {
    await unwrap((await helpApi()).POST("/requests/{requestId}/messages", { params: { path: { requestId } }, body: { text: field(form, "text") } }));
  } catch (error) {
    return problem(error);
  }
  revalidatePath(`/help/requests/${requestId}`);
  return { ok: true };
}
