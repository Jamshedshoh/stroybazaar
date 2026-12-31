import { DELIVERY_API_URL } from "@/lib/config";
import { getToken } from "@/lib/session";

/** A driver's private photo, for the driver themselves: delivery-api checks who asks and answers anyone else 404. */
export async function GET(_request: Request, { params }: { params: Promise<{ photoId: string }> }) {
  const token = await getToken();
  if (!token) return new Response(null, { status: 404 });
  const { photoId } = await params;
  const photo = await fetch(`${DELIVERY_API_URL}/photos/${encodeURIComponent(photoId)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!photo.ok) return new Response(null, { status: 404 });
  return new Response(photo.body, {
    headers: { "Content-Type": photo.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
