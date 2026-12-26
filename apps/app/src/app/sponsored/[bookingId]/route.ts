import { createApiClient } from "@stroybazaar/api-client";
import { safeRedirectPath } from "@stroybazaar/shared";
import type { NextRequest } from "next/server";
import { API_URL } from "@/lib/config";

/** Counts a click on a sponsored booking, then goes where the link pointed. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  try {
    await createApiClient(API_URL).POST("/sponsored/{bookingId}/click", { params: { path: { bookingId } } });
  } catch (error) {
    console.error("sponsored click", error);
  }
  return new Response(null, { status: 302, headers: { Location: safeRedirectPath(request.nextUrl.searchParams.get("to")), "Cache-Control": "no-store" } });
}
