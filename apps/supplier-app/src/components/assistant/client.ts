import type { AgentApi } from "@stroybazaar/api-client";

export type Conversation = NonNullable<AgentApi["AssistantConversation"]>;
export type CardRow = AgentApi["AssistantCard"];
export type Availability = AgentApi["AssistantAvailability"];

/** A refused request: the API's code, or "OFFLINE" when nothing answered. */
export class AssistantError extends Error {
  constructor(
    readonly code: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(code);
  }
}

const address = (path: string, supplierId: string) => `/assistant/${path}?supplier=${encodeURIComponent(supplierId)}`;
export const photoUrl = (fileId: string, supplierId: string) => address(`files/${fileId}`, supplierId);

/** Asks agent-api through this site's own route; `body` makes it a POST. */
export async function ask<T>(path: string, supplierId: string, body?: object | FormData): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(address(path, supplierId), {
      ...(body && { method: "POST" }),
      ...(body instanceof FormData ? { body } : body && { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    });
  } catch {
    throw new AssistantError("OFFLINE");
  }
  const data = (await answer.json().catch(() => null)) as { code?: string; details?: Record<string, unknown> } | null;
  if (!answer.ok) throw new AssistantError(data?.code ?? "OFFLINE", data?.details);
  return data as T;
}
