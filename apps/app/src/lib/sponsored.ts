import "server-only";
import { createApiClient, type Api } from "@stroybazaar/api-client";
import { after } from "next/server";
import { API_URL } from "./config";

/**
 * Counts a view for each sponsored booking the page rendered, after the response is sent. Never fails the
 * page. Counting is simple: every render counts, prefetches and bots included.
 */
export function recordViews(bookingIds: (string | null)[]) {
  const ids = [...new Set(bookingIds.filter((id): id is string => !!id))].slice(0, 20);
  if (!ids.length) return;
  after(async () => {
    try {
      await createApiClient(API_URL).POST("/sponsored/views", { body: { bookingIds: ids } });
    } catch (error) {
      console.error("sponsored views", error);
    }
  });
}

const EMPTY_HOME: Api["SponsoredHome"] = { carousel: [], deals: [] };
const EMPTY_CATALOG: Api["SponsoredCatalog"] = { banners: [], pinned: [] };

/** The home page's sponsored slides and deals row; empty when the API can't answer (ads never break a page). */
export async function sponsoredHome(city: Api["City"]): Promise<Api["SponsoredHome"]> {
  try {
    const { data } = await createApiClient(API_URL).GET("/sponsored/home", { params: { query: { city } } });
    return data ?? EMPTY_HOME;
  } catch {
    return EMPTY_HOME;
  }
}

export async function sponsoredCatalog(nodeId: string, city: Api["City"]): Promise<Api["SponsoredCatalog"]> {
  try {
    const { data } = await createApiClient(API_URL).GET("/sponsored/catalog/{nodeId}", { params: { path: { nodeId }, query: { city } } });
    return data ?? EMPTY_CATALOG;
  } catch {
    return EMPTY_CATALOG;
  }
}
