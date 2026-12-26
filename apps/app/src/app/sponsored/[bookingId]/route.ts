import { createApiClient } from "@stroybazaar/api-client";
import type { NextRequest } from "next/server";
import { API_URL } from "@/lib/config";

/** A path on this site only: never another site, and never `//host` or `/\host`, which browsers treat as one. */
const safePath = (to: string | null) => (to && to.startsWith("/") && !to.startsWith("//") && !to.startsWith("/\\") ? to : "/");

/** Counts a click on a sponsored booking, then goes where the link pointed. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  try {
    await createApiClient(API_URL).POST("/sponsored/{bookingId}/click", { params: { path: { bookingId } } });
  } catch (error) {
    console.error("sponsored click", error);
  }
  return new Response(null, { status: 302, headers: { Location: safePath(request.nextUrl.searchParams.get("to")), "Cache-Control": "no-store" } });
}
