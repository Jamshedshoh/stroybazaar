import { getViewer } from "@/lib/api";
import { AGENT_API_URL } from "@/lib/config";
import { getToken } from "@/lib/session";

/** What the panel may ask agent-api for; anything else isn't passed on. */
const ALLOWED: [method: string, path: RegExp][] = [
  ["GET", /^assistant$/],
  ["GET", /^conversations\/latest$/],
  ["POST", /^conversations$/],
  ["GET", /^conversations\/[\w-]+$/],
  ["POST", /^conversations\/[\w-]+\/messages$/],
  ["POST", /^files$/],
  ["GET", /^files\/[\w-]+$/],
  ["POST", /^cards\/[\w-]+\/approve$/],
];
/** A photo is at most 3.5 MB; the rest is the form around it. */
const MAX_BYTES = 4 * 1024 * 1024;

const refuse = (status: number, code: string, message: string) => Response.json({ code, message }, { status });

/** As for server actions: a page on another site can't make the browser send with this one's cookie. */
function fromThisSite(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return !!origin && URL.canParse(origin) && new URL(origin).host === host;
}

/**
 * Passes the assistant panel's requests on to agent-api as the signed-in person. The panel names the supplier it was
 * opened for: after a switch in another tab it gets 409, so a chat never acts for a supplier it wasn't opened for.
 */
async function pass(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!ALLOWED.some(([method, allowed]) => method === request.method && allowed.test(path))) return refuse(404, "NOT_FOUND", "Not found.");
  if (request.method !== "GET" && !fromThisSite(request)) return refuse(403, "WRONG_ORIGIN", "Not allowed from another site.");
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return refuse(413, "TOO_LARGE", "Too large.");

  const viewer = await getViewer();
  if (viewer.status === "anonymous") return refuse(401, "UNAUTHORIZED", "Sign in again.");
  if (viewer.status !== "ok" || new URL(request.url).searchParams.get("supplier") !== viewer.supplier.id) {
    return refuse(409, "SUPPLIER_SWITCHED", "The supplier changed since this chat was opened.");
  }

  const type = request.headers.get("content-type");
  try {
    const answer = await fetch(`${AGENT_API_URL}/${path}`, {
      method: request.method,
      headers: { Authorization: `Bearer ${await getToken()}`, "X-Supplier-Id": viewer.supplier.id, ...(type && { "Content-Type": type }) },
      body: request.method === "GET" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      // Saving a card uploads its photo and adds the product: up to 30 s each.
      signal: AbortSignal.timeout(75_000),
    });
    return new Response(answer.body, {
      status: answer.status,
      headers: {
        "Content-Type": answer.headers.get("content-type") ?? "application/json",
        "Cache-Control": answer.headers.get("cache-control") ?? "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(`assistant request failed: ${error instanceof Error ? error.name : "error"}`);
    return refuse(503, "ASSISTANT_UNREACHABLE", "The assistant can't be reached.");
  }
}

export { pass as GET, pass as POST };
