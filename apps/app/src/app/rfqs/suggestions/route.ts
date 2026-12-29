import { NextResponse, type NextRequest } from "next/server";
import { api, unwrap } from "@/lib/api";
import { getCity } from "@/lib/city";

/** Products for the quote request form's search, from suppliers delivering to the buyer's city. */
export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams.get("search")?.trim().slice(0, 100);
  if (!search) return NextResponse.json([]);
  try {
    const [client, city] = await Promise.all([api(), getCity()]);
    return NextResponse.json(await unwrap(client.GET("/catalog/product-suggestions", { params: { query: { search, city } } })));
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "search failed" }, { status: 502 });
  }
}
