import { ApiRequestError, createSupplierClient, unwrap } from "@stroybazaar/api-client";

/** supplier-api, read as the supplier staff member who is asking. */
export type Reader = ReturnType<typeof createReader>;

/** What a tool tells the assistant when it can't answer: no addresses, no tokens. */
export class ToolProblem extends Error {}

const TIMEOUT_MS = 10_000;

/** The answer, or null when supplier-api has no such thing. */
async function read<T>(request: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T | null> {
  try {
    return await unwrap(request);
  } catch (error) {
    if (error instanceof ApiRequestError) {
      if (error.status === 404 && error.code === "NOT_FOUND") return null;
      if (error.status === 401 || error.status === 403) throw new ToolProblem("The supplier's sign-in isn't accepted any more. They need to sign in again.");
      if (error.status < 500 && error.status !== 404) throw new ToolProblem(`StroyBazaar refused this: ${error.code}.`);
      console.error(`supplier-api answered ${error.status} ${error.code}`);
    } else {
      console.error(`supplier-api can't be reached: ${error instanceof Error ? error.name : "error"}`);
    }
    throw new ToolProblem("StroyBazaar can't be reached right now. Try again in a moment.");
  }
}

export function createReader(baseUrl: string, token: string, supplierId?: string) {
  const api = createSupplierClient(baseUrl, token, supplierId);
  const signal = () => AbortSignal.timeout(TIMEOUT_MS);
  return {
    searchSubgroups: async (search: string) => (await read(api.GET("/catalog/subgroups", { params: { query: { search } }, signal: signal() }))) ?? [],
    nodes: (parentId?: string) => read(api.GET("/catalog/nodes", { params: { query: { parentId } }, signal: signal() })),
    subgroup: (subgroupId: string) => read(api.GET("/catalog/subgroups/{subgroupId}", { params: { path: { subgroupId } }, signal: signal() })),
    units: async () => (await read(api.GET("/units", { signal: signal() }))) ?? [],
    products: async () => (await read(api.GET("/products", { signal: signal() }))) ?? [],
    orders: async (status?: "placed" | "confirmed" | "out_for_delivery" | "delivered" | "confirmed_receipt") =>
      (await read(api.GET("/orders", { params: { query: { status } }, signal: signal() }))) ?? [],
    order: (orderId: string) => read(api.GET("/orders/{orderId}", { params: { path: { orderId } }, signal: signal() })),
  };
}
